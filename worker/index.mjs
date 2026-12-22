import { authRequest } from './auth.mjs';
import { previewRequest } from './link-preview.mjs';
export default {
  async fetch(request,env) {
    try {
      const preview = await previewRequest(request,env);if(preview)return preview;
      const response = await authRequest(request,env);
      if (response) return response;
      const asset=await env.ASSETS.fetch(request);
      if(['/', '/index.html', '/sw.js'].includes(new URL(request.url).pathname)){const headers=new Headers(asset.headers);headers.set('Cache-Control','no-store');return new Response(asset.body,{status:asset.status,headers});}
      return asset;
    } catch { return Response.json({error:'riilay is temporarily unavailable'},{status:503,headers:{'Cache-Control':'no-store'}}); }
  }
};
