import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({root:'ios-ui',base:'./',plugins:[react()],build:{outDir:'../ios-native/Relay/WebUI',emptyOutDir:true,modulePreload:false,rollupOptions:{output:{format:'iife',inlineDynamicImports:true}}},server:{host:'127.0.0.1',port:5187,strictPort:true,fs:{allow:[process.cwd()]}}});
