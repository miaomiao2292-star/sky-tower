import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const outDir = fileURLToPath(new URL('dist-weixin', import.meta.url));
const entryFile = fileURLToPath(new URL('src/weixin.ts', import.meta.url));

function weixinMiniGameMetaPlugin(): Plugin {
  return {
    name: 'weixin-minigame-meta',
    closeBundle() {
      mkdirSync(outDir, { recursive: true });

      const gameJson = {
        deviceOrientation: 'portrait',
        showStatusBar: false
      };

      const projectConfigJson = {
        description: 'Sky Tower WeChat Mini Game project configuration',
        packOptions: {
          ignore: []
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
        libVersion: '3.4.0',
        appid: 'touristappid',
        projectname: 'sky-tower',
        condition: {}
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
