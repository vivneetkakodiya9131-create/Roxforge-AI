import * as esbuild from 'esbuild';
import type { ProjectFile } from '../db/schema.ts';
import { detectPreviewErrors, type CodeDiagnostic } from '../utils/forgeLogic.ts';

export interface BuildResult {
  success: boolean;
  diagnostics: CodeDiagnostic[];
  bundleJs?: string;
  bundleCss?: string;
  errorOutput?: string;
}

export async function verifyAndBundleProject(files: ProjectFile[]): Promise<BuildResult> {
  const diagnostics = detectPreviewErrors(files);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    return {
      success: false,
      diagnostics,
      errorOutput: errors.map((e) => `${e.file}:${e.line} - ${e.message}`).join('\n'),
    };
  }

  const cssFiles = files.filter((f) => f.path.endsWith('.css'));
  const combinedCss = cssFiles.map((f) => `/* ${f.path} */\n${f.content}`).join('\n\n');

  const entryFile =
    files.find((f) => f.path === 'src/main.tsx' || f.path === 'src/main.ts' || f.path === 'src/App.tsx') ||
    files.find((f) => f.path.endsWith('.js') || f.path.endsWith('.ts') || f.path.endsWith('.tsx'));

  if (!entryFile) {
    return {
      success: true,
      diagnostics,
      bundleCss: combinedCss,
      bundleJs: 'console.log("RoxForge minimal runtime ready.");',
    };
  }

  // Virtual file system plugin for esbuild
  const virtualFilesPlugin: esbuild.Plugin = {
    name: 'virtual-files',
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        let cleanPath = args.path.replace(/^\.\/+/, '');
        if (cleanPath.startsWith('src/')) cleanPath = cleanPath;
        else if (!cleanPath.startsWith('/') && !cleanPath.startsWith('http')) {
          const resolved = files.find(
            (f) => f.path === cleanPath || f.path === `src/${cleanPath}` || f.path === `src/${cleanPath}.tsx`,
          );
          if (resolved) return { path: resolved.path, namespace: 'virtual' };
        }
        const found = files.find(
          (f) => f.path === args.path || f.path === cleanPath || f.path === `src/${cleanPath}`,
        );
        if (found) {
          return { path: found.path, namespace: 'virtual' };
        }
        if (args.path.startsWith('.') || args.path.startsWith('/')) {
          const candidate = files.find(
            (f) => f.path.endsWith(args.path.replace(/^\.\//, '')) || f.path.includes(args.path),
          );
          if (candidate) {
            return { path: candidate.path, namespace: 'virtual' };
          }
        }
        return { path: args.path, external: true };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual' }, (args) => {
        const file = files.find((f) => f.path === args.path || f.path === `src/${args.path}`);
        if (!file) {
          return {
            contents: `export default {}; console.warn("Missing virtual module: ${args.path}");`,
            loader: 'js',
          };
        }
        let loader: esbuild.Loader = 'js';
        if (file.path.endsWith('.tsx')) loader = 'tsx';
        else if (file.path.endsWith('.ts')) loader = 'ts';
        else if (file.path.endsWith('.jsx')) loader = 'jsx';
        else if (file.path.endsWith('.css')) loader = 'css';

        return {
          contents: file.content,
          loader,
        };
      });
    },
  };

  try {
    const result = await esbuild.build({
      entryPoints: [entryFile.path],
      bundle: true,
      write: false,
      format: 'iife',
      target: ['es2020'],
      jsx: 'automatic',
      plugins: [virtualFilesPlugin],
      define: {
        'process.env.NODE_ENV': '"development"',
      },
    });

    const outputJs = result.outputFiles.find((o) => o.path.endsWith('.js') || o.path.includes('entry') || true);
    const bundleJs = outputJs ? new TextDecoder().decode(outputJs.contents) : '';

    return {
      success: true,
      diagnostics,
      bundleJs,
      bundleCss: combinedCss,
    };
  } catch (error: unknown) {
    const errMessage = error instanceof Error ? error.message : String(error);
    diagnostics.push({
      file: entryFile.path,
      line: 1,
      message: `Bundler error: ${errMessage.slice(0, 300)}`,
      severity: 'error',
    });
    return {
      success: false,
      diagnostics,
      errorOutput: errMessage,
    };
  }
}

export function buildSandboxedPreviewHtml(files: ProjectFile[], projectName: string, bundleJs?: string, bundleCss?: string): string {
  const indexFile = files.find((f) => f.path === 'index.html' || f.path.endsWith('/index.html'));
  const cssContent = bundleCss || files.filter((f) => f.path.endsWith('.css')).map((f) => f.content).join('\n');
  const jsContent = bundleJs || files.filter((f) => f.path.endsWith('.js') && !f.path.includes('server')).map((f) => f.content).join('\n');

  const errorBridgeScript = `
    <script>
      window.addEventListener('error', function(event) {
        window.parent.postMessage({
          type: 'ROXFORGE_PREVIEW_ERROR',
          message: event.message || String(event.error),
          source: event.filename || 'preview',
          line: event.lineno || 1
        }, '*');
      });
      window.addEventListener('unhandledrejection', function(event) {
        window.parent.postMessage({
          type: 'ROXFORGE_PREVIEW_ERROR',
          message: event.reason?.message || String(event.reason),
          source: 'unhandledrejection',
          line: 1
        }, '*');
      });
      window.addEventListener('DOMContentLoaded', function() {
        window.parent.postMessage({
          type: 'ROXFORGE_PREVIEW_READY',
          title: document.title || ${JSON.stringify(projectName)},
          nonEmpty: document.body.innerHTML.trim().length > 20
        }, '*');
      });
    </script>
  `;

  if (indexFile) {
    let html = indexFile.content;
    if (cssContent) {
      html = html.includes('</head>')
        ? html.replace('</head>', `<style>\n${cssContent}\n</style>\n${errorBridgeScript}\n</head>`)
        : `<style>${cssContent}</style>\n${errorBridgeScript}\n${html}`;
    } else {
      html = html.includes('</head>')
        ? html.replace('</head>', `${errorBridgeScript}\n</head>`)
        : `${errorBridgeScript}\n${html}`;
    }

    if (jsContent) {
      html = html.includes('</body>')
        ? html.replace('</body>', `<script>\n${jsContent}\n</script>\n</body>`)
        : `${html}\n<script>${jsContent}</script>`;
    }
    return html;
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(projectName)}</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #0f172a; padding: 32px; }
    .shell { max-width: 880px; margin: 0 auto; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 28px; }
    h1 { margin: 0 0 8px; font-size: 24px; color: #0f172a; }
    p { color: #475569; line-height: 1.6; }
    ${cssContent}
  </style>
  ${errorBridgeScript}
</head>
<body>
  <div id="root" class="shell">
    <h1>${escapeHtml(projectName)}</h1>
    <p>RoxForge live preview sandbox active (${files.length} files).</p>
  </div>
  <script>${jsContent}</script>
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
