export const issuer = 'https://portal.flexlogistics.pro';
export const resource = issuer + '/api/mcp';
export const scope = 'fxl.read';
export const actionScope = 'fxl.write';
export const accessScopes = [scope, actionScope];
export const metadata = issuer + '/.well-known/oauth-protected-resource/api/mcp';

export function discovery(path: string) {
  const resourceDoc = path === '/.well-known/oauth-protected-resource' || path === new URL(metadata).pathname;
  if (!resourceDoc && path !== '/.well-known/oauth-authorization-server') return null;
  return Response.json(resourceDoc ? {
    resource, authorization_servers: [issuer], scopes_supported: accessScopes, bearer_methods_supported: ['header'],
  } : {
    issuer, authorization_endpoint: resource + '/authorize', token_endpoint: resource + '/token',
    registration_endpoint: resource + '/register', scopes_supported: [scope, actionScope],
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
    authorization_response_iss_parameter_supported: true,
  }, { headers: { 'Access-Control-Allow-Origin': '*' } });
}
