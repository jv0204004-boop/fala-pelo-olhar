import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// Versão de uma página só, para pré-visualização sem câmera.
export default defineConfig({ base: './', publicDir: false, plugins: [viteSingleFile()], build: { outDir: 'dist-preview' } });
