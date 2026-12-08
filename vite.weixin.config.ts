import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const outDir = fileURLToPath(new URL('dist-weixin', import.meta.url));
const entryFile = fileURLToPath(new URL('src/weixin.ts', import.meta.url));

function weixinMiniGameMetaPlugin(): Plugin {
  let preservedAppId = 'touristappid';
  let preservedLibVersion = '3.16.1';

  return {
    name: 'weixin-minigame-meta',
    buildStart() {
      const cfgPath = `${outDir}/project.config.json`;
      if (!existsSync(cfgPath)) return;
      try {
        const prev = JSON.parse(readFileSync(cfgPath, 'utf8')) as {
          appid?: string;
          libVersion?: string;
        };
        if (typeof prev.appid === 'string' && prev.appid.trim()) {
          preservedAppId = prev.appid.trim();
        }
        if (typeof prev.libVersion === 'string' && prev.libVersion.trim()) {
          preservedLibVersion = prev.libVersion.trim();
        }
      } catch {
        // Fall back to defaults if existing project.config.json is malformed
      }
    },
    closeBundle() {
      mkdirSync(outDir, { recursive: true });

      const gameJson = {
        deviceOrientation: 'portrait',
        showStatusBar: false
      };

      const projectConfigJson = {
        description: 'Sky Tower WeChat Mini Game project configuration',
        packOptions: {
          ignore: [],
          include: []
        },
        setting: {
          urlCheck: false,
          es6: true,
          enhance: true,
          postcss: false,
          minified: false,
          newFeature: true,
          autoAudits: false,
          checkInvalidKey: true,
          checkSiteMap: false,
          uploadWithSourceMap: true,
          babelSetting: {
            ignore: [],
            disablePlugins: [],
            outputPath: ''
          }
        },
        compileType: 'game',
        libVersion: preservedLibVersion,
        appid: preservedAppId,
        projectname: '高空叠楼大师',
        editorSetting: {
          tabIndent: 'insertSpaces',
          tabSize: 2
        }
      };

      writeFileSync(`${outDir}/game.json`, `${JSON.stringify(gameJson, null, 2)}\n`, 'utf8');
      writeFileSync(
        `${outDir}/project.config.json`,
        `${JSON.stringify(projectConfigJson, null, 2)}\n`,
        'utf8'
      );
    }
  };
}

export default defineConfig({
  base: './',
  define: {
    'process.env.NODE_ENV': JSON.stringify('production')
  },
  plugins: [weixinMiniGameMetaPlugin()],
  build: {
    outDir,
    emptyOutDir: true,
    target: 'es2020',
    minify: 'esbuild',
    sourcemap: false,
    lib: {
      entry: entryFile,
      name: 'SkyTowerWeixin',
      formats: ['iife'],
      fileName: () => 'game.js'
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true
      }
    }
  }
});
