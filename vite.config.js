import { createCaseApi } from './server/api.js';

function useCases(server) {
  const api = createCaseApi({dataDir: process.env.CASE_DATA_DIR});
  server.httpServer?.once('close',api.close);
  server.middlewares.use((req,res,next) => {
    if (req.url?.startsWith('/api/')) api(req,res).catch(next);
    else next();
  });
}
export default {
  plugins: [{name:'local-case-api',configureServer:useCases,configurePreviewServer:useCases}],
  resolve:{preserveSymlinks:true},
  server:{
    host:'127.0.0.1',port:4173,strictPort:true,
    fs:{strict:true,deny:[
      // Setting fs.deny replaces Vite's defaults.
      '.env','.env.*','*.{crt,pem}','**/.git/**',
      '**/archive/**','**/server/**','**/deliverables/**','**/reference/**','**/.qa/**','**/.publish/**',
      '*.sqlite','*.sqlite-*'
    ]}
  },
  build:{chunkSizeWarningLimit:1000}
};
