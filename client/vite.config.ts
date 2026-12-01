import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({root:path.resolve('client'),plugins:[react()],server:{port:5173,strictPort:true,proxy:{'/api':'http://127.0.0.1:4000','/uploads':'http://127.0.0.1:4000','/socket.io':{target:'http://127.0.0.1:4000',ws:true}}},build:{outDir:'../dist/client',emptyOutDir:true}});
