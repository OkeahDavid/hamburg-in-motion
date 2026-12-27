import fs from 'node:fs';
const read=p=>fs.readFileSync('src/'+p,'utf8');
const core=read('core.js'),html=read('index.html').replace('/*CSS*/',()=>read('style.css')).replace('/*CORE*/',()=>core).replace('/*JS*/',()=>read('app.js'));
fs.mkdirSync('dist/server',{recursive:true});fs.writeFileSync('dist/server/index.js',core+'\nconst HTML='+JSON.stringify(html)+';\n'+read('server.js'));
