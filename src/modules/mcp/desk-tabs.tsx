import { TabLinks } from '@/ui';

export function DeskTabs({ locale, mcp }: { locale:string; mcp:boolean }) {
  const base = '/' + locale + '/staff/pricing-desk/account';
  return <div className="mb-5"><TabLinks tabs={[
    { href:base, label:locale==='ar'?'حسابي':locale==='zh'?'我的账户':'My account', active:!mcp },
    { href:base+'/mcp', label:locale==='ar'?'ربط MCP':locale==='zh'?'连接 MCP':'Connect MCP', active:mcp },
  ]} /></div>;
}
