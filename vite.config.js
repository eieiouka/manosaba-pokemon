import {defineConfig} from 'vite';
export default defineConfig({server:{proxy:{'/pvp-api':{target:'http://127.0.0.1:8788',changeOrigin:true,rewrite:path=>path.replace(/^\/pvp-api/,'')}}}});
