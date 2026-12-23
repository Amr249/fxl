// Compile only UI literals from staff pages and their components. Never execute application code.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const consoleRoot = 'src/app/[locale]/staff/(console)';
const output = 'src/modules/assistant/console-index.json';
const roles = ['admin','support','ops','finance'];
const clean = s => s.replace(/\s+/g,' ').trim();
const allowed = s => s.length >= 2 && s.length <= 78 && /[\p{L}]/u.test(s) && !/[<>{}@\\=]|https?:|^[\d+]/.test(s);
function walk(node, fn) {
  if (fn(node) !== false) ts.forEachChild(node, child => { walk(child,fn); });
}

function parse(file) {
  const source = fs.readFileSync(file,'utf8');
  const tree = ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const imports = new Map(), declarations = new Map();
  for (const node of tree.statements) {
    if (ts.isFunctionDeclaration(node) && node.name) declarations.set(node.name.text,node);
    if (ts.isVariableStatement(node)) for (const d of node.declarationList.declarations) declarations.set(d.name.getText(),d);
    if (!ts.isImportDeclaration(node)) continue;
    const name = node.moduleSpecifier.text;
    if (!name.startsWith('@/modules/') && !name.startsWith('.')) continue;
    const base = name.startsWith('@/') ? 'src/'+name.slice(2) : path.join(path.dirname(file),name).replaceAll('\\','/');
    const target = ['.tsx','.ts','/index.tsx'].map(ext=>base+ext).find(p=>fs.existsSync(p));
    if (!target) continue;
    const clause = node.importClause;
    if (clause?.name) imports.set(clause.name.text,[target,'default']);
    for (const el of clause?.namedBindings?.elements ?? []) imports.set(el.name.text,[target,el.propertyName?.text ?? el.name.text]);
  }
  return {source,tree,imports,declarations};
}

function dictionary(info) {
  const words = new Map();
  function add(node,lang,keys) {
    if (!node) return;
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return add(node.expression,lang,keys);
    if (ts.isObjectLiteralExpression(node)) {
      for (const p of node.properties) if (ts.isPropertyAssignment(p)) {
        const key = p.name.text;
        if (key === 'ar' || key === 'en') add(p.initializer,key,[]);
        else if (key !== 'zh') add(p.initializer,lang,[...keys,key]);
      }
    } else if (lang && ts.isStringLiteralLike(node) && allowed(node.text)) {
      const k = keys.join('.');
      if (!words.has(k)) words.set(k,{});
      words.get(k)[lang] = clean(node.text);
    }
  }
  for (const [key,n] of info.declarations) add(n.initializer,['ar','en'].includes(key)?key:null,[]);
  return words;
}

export function generateConsoleIndex(root=consoleRoot, destination=output) {
  const files = new Map(), dictionaries = new Map(), pages = [];
  function read(file) {
    if (!files.has(file)) files.set(file,parse(file));
    return files.get(file);
  }
  function dict(file) {
    if (!dictionaries.has(file)) dictionaries.set(file,dictionary(read(file)));
    return dictionaries.get(file);
  }
  for (const rel of fs.readdirSync(root,{recursive:true}).map(s=>s.replaceAll('\\','/')).sort()) {
    if (!/(^|\/)page\.tsx$/.test(rel)) continue;
    const file = root+'/'+rel, info = read(file);
    const route = '/staff'+('/'+rel).slice(0,-9).replace(/\/\([^/]+\)/g,'');
    if (/const OPEN\s*=\s*false/.test(info.source)) continue;
    let access = ['admin'];
    walk(info.tree,n=>{
      if (!ts.isCallExpression(n) || n.expression.getText() !== 'requireStaff') return;
      const arg = n.arguments[1];
      if (!arg) access = roles;
      else if (ts.isArrayLiteralExpression(arg)) access = roles.filter(r=>r==='admin'||arg.elements.some(e=>e.text===r));
    });
    if (/if\s*\(me\.role !== 'admin'\)\s*notFound/.test(info.source)) access = ['admin'];
    const labels = {ar:new Set(), en:new Set()}, visited = new Set();
    let editorCard;
    function scan(file,node,depth,parents=[]) {
      if (!node || depth>5 || visited.has(node)) return;
      visited.add(node);
      const {imports,declarations} = read(file);
      const sources = [...new Set([...Array.from(imports.values(),v=>v[0]).filter(p=>/(i18n|labels|dict)\.ts$/.test(p)),...parents])];
      const refs = [], bindings = new Map();
      walk(node,n=>{
        if (!ts.isVariableDeclaration(n) || !n.initializer) return;
        const match = n.initializer.getText().match(/^(\w+)\(locale\)((?:\.\w+)*)$/);
        const origin = match && imports.get(match[1])?.[0];
        if (origin && sources.includes(origin)) bindings.set(n.name.getText(),[origin,match[2].slice(1)]);
      });
      function capture(expr) {
        if (!expr) return;
        if (ts.isJsxExpression(expr)) return capture(expr.expression);
        if (ts.isConditionalExpression(expr)) { capture(expr.whenTrue); capture(expr.whenFalse); return; }
        if (ts.isJsxText(expr)||ts.isStringLiteralLike(expr)) {
          const s = clean(expr.text);
          if (allowed(s) && !/[\u4e00-\u9fff]/.test(s)) labels[/[\u0600-\u06ff]/.test(s)?'ar':'en'].add(s);
        } else if (ts.isPropertyAccessExpression(expr)) {
          const [root,...parts] = expr.getText().split('.');
          const binding = bindings.get(root);
          if (binding?.[1]) parts.unshift(binding[1]);
          for (const p of binding?[binding[0]]:sources) {
            const words = dict(p);
            const hits = [...words.keys()].filter(k=>k===parts.join('.') || k.endsWith('.'+parts.join('.')));
            if (hits.length !== 1) continue;
            const pair = words.get(hits[0]);
            for (const lang of ['ar','en']) if (pair[lang]) labels[lang].add(pair[lang]);
            return pair;
          }
        }
      }
      walk(node,n=>{
        if (ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n)) {
          const tag=n.tagName.getText();
          if (/^[A-Z]/.test(tag)) refs.push(tag);
          for (const a of n.attributes.properties) if (ts.isJsxAttribute(a) && ['label','title','aria-label','placeholder'].includes(a.name.text)) {
            const pair = capture(a.initializer);
            if (tag==='Card' && a.name.text==='label' && route==='/staff/customers/[id]' &&
                n.parent.children?.some(c=>ts.isJsxExpression(c)&&c.expression?.getText()==='editor')) editorCard=pair;
          }
          if (/^(button|Button|ButtonLink|SubmitButton|TextLink|Link|SectionLabel|h[1-4]|legend|label|a)$/.test(tag))
            for (const child of n.parent.children ?? []) if (ts.isJsxOpeningElement(n)) capture(child);
        }
      });
      for (const tag of new Set(refs)) {
        const [p,key] = imports.get(tag) ?? [file,tag];
        if (!p.endsWith('.tsx') || p.startsWith('src/ui/')) continue;
        const target = p===file?declarations.get(key):read(p).declarations.get(key);
        scan(p,target,depth+1,sources);
      }
    }
    scan(file,info.tree,0);
    pages.push({route,access,ar:[...labels.ar],en:[...labels.en],editorCard});
  }
  if (!pages.length) throw Error('Missing staff console pages');
  const json = JSON.stringify(pages,null,2)+'\n';
  if (!fs.existsSync(destination) || fs.readFileSync(destination,'utf8').replaceAll('\r\n','\n')!==json) fs.writeFileSync(destination,json);
  return pages;
}
