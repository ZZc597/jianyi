// 从项目目录执行 node tests/regression.cjs，需要 playwright 和 Chrome。
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const url = pathToFileURL(require('node:path').resolve('减一.html')).href
let failures=0,checks=0
async function run(b,name,fn,options={}){
 const c=await b.newContext({offline:true,...options}),errors=[]
 try{
  await c.addInitScript(()=>localStorage.setItem('minus-one-tour-v1','done'))
  async function open(){
   const p=await c.newPage()
   p.on('pageerror',e=>errors.push(e.message))
   p.setDefaultTimeout(3500)
   await p.goto(url)
   return p
  }
  await fn(await open(),open)
  assert.deepEqual(errors,[])
  console.log('PASS',name)
 }catch(e){failures++;console.error('FAIL',name,e.message.slice(0,480),errors)}
 finally{checks++;await c.close()}
}
async function main(b){
 await run(b,'姓名、编号、材料、日期、副本交叉识别',async p=>{
  const bad=await p.evaluate(()=>{
   const t=parse('测试','学号\t姓名\n001\t林晨\n002\t陈宁\n003\t林晨\nA004\t王雪','照片/证件照,报名表,表')
   const cases=[
    ['001_王伟_照片',-1,0],['林晨_照片',-1,0],['001_陈宁_照片',-1,0],
    ['003_林晨_证件照（1）',2,0],['A004王雪报名表',3,1],['002_照片',1,0],
    ['999_陈宁_照片',-1,0],['X002陈宁照片',-1,0],['陈宁照片_20261219',1,0],
    ['陈宁照片_v1',1,0],['001_林晨_照片_2026-12-19',0,0],['陈宁报名表_照片',1,-1],
    ['陈宁宁_照片',-1,0],['002_陈宁_王伟_照片',-1,0],['照片_001_002',-1,0],
    ['陈宁002照片',1,0],['001_林晨_报名表_表',0,-1],['林晨_照片_最终版',-1,0]
   ]
   return cases.filter(([s,i,j])=>{let a=classifyFile(s+'.jpg',t.people,t.types);return a.person!==i||a.kind!==j})
  })
  assert.deepEqual(bad,[])
 })
 await run(b,'未收件和全部忽略时不生成催交',async p=>{
  assert.deepEqual(await p.evaluate(()=>{
   projects.push(parse('空','1 甲\n2 乙','照片'));switchTo(1)
   const hidden=()=>$('note').hidden&&$('copy').disabled&&!$('note').value&&!$('noticeTools').getClientRects().length
   const checks=[hidden()];addFiles(['1_照片.txt']);checks.push(!hidden())
   change(()=>project().files[0].ignore=true);checks.push(hidden())
   return checks
  }),[true,true,true])
 })
 await run(b,'草稿、筛选、撤销与重开',async p=>{
  await p.evaluate(()=>{projects.push(parse('草稿','1 甲\n2 乙\n3 丙','照片,表'));switchTo(1);addFiles(['1_照片.txt'])})
  await p.selectOption('#scope','1')
  await p.fill('#note','乙的私信')
  await p.fill('#due','周五')
  await p.locator('#tabs button').nth(1).click()
  await p.evaluate(()=>addFiles(['3_表.txt']))
  await p.fill('#due','周六')
  await p.click('#undo')
  for(let i=0;i<2;i++){
   await p.waitForFunction(()=>JSON.parse(localStorage.getItem('minus-one-team-1'))?.projects[1]?.due==='周六')
   assert.deepEqual(await p.evaluate(()=>[$('due').value,$('scope').value,$('note').value,project().files.length]),['周六','1','乙的私信',1])
   if(!i)await p.reload()
  }
 })
 await run(b,'重复追加与轮次统计',async p=>{
  assert.deepEqual(await p.evaluate(()=>{
   projects.push(parse('重复','1 甲\n2 乙','照片'));switchTo(1)
   const file=()=>new File(['a'],'1_照片.txt',{lastModified:123})
   addFiles([file()]);addFiles([file(),'2_照片.txt']);addFiles([file(),'2_照片.txt'])
   return [project().files.length,state.dupCount,state.gain.map(r=>r.id)]
  }),[2,0,['2']])
 })
 await run(b,'两个窗口切筛选不相互覆盖',async(p,open)=>{
  const other=await open()
  await p.evaluate(()=>{projects.push(parse('新增','1 甲','照片'));switchTo(1)})
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('minus-one-team-1'))?.projects.length===2)
  await other.locator('#tabs button').last().click()
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem(key)).projects[1]?.name),'新增')
 })
 await run(b,'主件缺失时不允许拿副本生成不完整整理包',async p=>{
  const actions=await p.evaluate(()=>{
   projects.push(parse('包','1 甲','照片'));switchTo(1)
   addFiles(['1_照片.txt',new File(['copy'],'1_照片(1).txt')])
   openExport(project(),state)
   return Array.from($('contents').querySelectorAll('button:not(:disabled)'),x=>x.textContent)
  })
  assert.deepEqual(actions,['去重新关联原件','仅下载报表'])
 })

 await run(b,'真实选文件夹、拖放、忽略、重连、逐字节核验 ZIP 和三张表',async p=>{
  const dir=require('node:path').resolve('模拟收件')
  const fs=require('node:fs')
  const click=s=>p.getByText(s,{exact:true}).first().click()
  async function folder(){
   const chooser=p.waitForEvent('filechooser')
   await click('选文件夹')
   await (await chooser).setFiles(dir)
  }
  await p.click('#create')
  await p.locator('#contents input').first().fill('文件测试')
  await p.locator('#contents textarea').first().fill(fs.readFileSync('样例名单.txt','utf8'))
  await folder()
  await p.getByText('已添加 8 个文件').waitFor()
  await click('创建并核对')
  assert.equal(await p.innerText('#meter'),'有效材料 5 / 8')
  await p.locator('#issues [draggable=true]').filter({hasText:'林晨_照片.txt'}).dragTo(p.locator('[data-r="2"][data-c="0"]'))
  await click('确认放入');await click('忽略')
  assert.match(await p.inputValue('#note'),/002、004/)
  await p.waitForFunction(()=>!dirty)
  await p.reload()
  await p.click('#relink')
  await folder()
  await p.getByText(/已关联 8 份/).first().waitFor()
  await p.click('#closeDlg')
  await p.click('#pack')
  await p.evaluate(()=>{window.download=(blob,name)=>window.result={blob,name}})
  await click('下载整理包')
  await p.waitForFunction(()=>window.result)
  const {files,sheets}=await p.evaluate(async()=>{
   const zip=await JSZip.loadAsync(await result.blob.arrayBuffer(),{checkCRC32:true})
   let files={},sheets={}
   for(const x of Object.values(zip.files)){
    if(x.dir)continue
    if(!x.name.endsWith('.xlsx'))files[x.name]=Array.from(await x.async('uint8array'))
    else{
     const wb=await JSZip.loadAsync(await x.async('uint8array'),{checkCRC32:true})
     const xml=await wb.file('xl/worksheets/sheet1.xml').async('string')
     const doc=new DOMParser().parseFromString(xml,'text/xml')
     sheets[x.name]=Array.from(doc.querySelectorAll('row'),r=>Array.from(r.querySelectorAll('t'),t=>t.textContent))
    }
   }
   return {files,sheets}
  })
  assert.equal(Object.keys(files).length,7)
  assert.equal(sheets['材料统计表.xlsx'].length,5)
  assert.deepEqual(sheets['缺交名单.xlsx'].slice(1).map(r=>r[0]),['002','004'])
  const log=sheets['文件清单.xlsx'].slice(1)
  assert.equal(log.length,8)
  assert.equal(log.filter(r=>r[1]==='重复文件').length,1)
  for(const [src,label,dest] of log){
   if(src.endsWith('005_报名表.txt'))assert.equal(label,'已忽略')
   else {
    assert.deepEqual(files[dest],Array.from(fs.readFileSync(src)))
    if(src.endsWith('/林晨_照片.txt'))assert.equal(dest,'003_林晨/003_林晨_照片.txt')
   }
  }
 })
 await run(b,'同名同大小同时间不同目录，单个候选不能误绑两份',async p=>{
  const result=await p.evaluate(()=>{
   const make=(path,text)=>{
    const file=new File([text],'001_照片.txt',{lastModified:42})
    Object.defineProperty(file,'webkitRelativePath',{value:path+'/001_照片.txt'})
    return file
   }
   const a=make('一','a'),b=make('二','b'),c=make('三','c')
   projects.push(parse('重连','001 甲','照片'));switchTo(1)
   addFiles([a]);addFiles([b]);addFiles([a,b]);sources.clear()
   const rows=project().files
   const result=[rows.length,matchSources(rows,[c]).size,matchSources(rows,[a]).size,matchSources(rows,[a,c]).size]
   const pairs=matchSources(rows,[b,a])
   return [...result,pairs.get(rows[0])===a,pairs.get(rows[1])===b]
  })
  assert.deepEqual(result,[2,0,1,1,true,true])
 })
 await run(b,'读原件失败时停止打包并解除失效关联',async p=>{
  await p.evaluate(()=>{
   projects.push(parse('读失败','001 甲','照片'));switchTo(1)
   let x=new File(['hi'],'001_照片.jpg')
   x.arrayBuffer=async()=>{throw Error('unreadable')}
   addFiles([x]);window.download=()=>window.wrote=true;openExport(project(),state)
  })
  await p.getByText('下载整理包',{exact:true}).click()
  await p.waitForFunction(()=>$('feedback').textContent.includes('重新关联'))
  assert.deepEqual(await p.evaluate(()=>[!!window.wrote,sources.size,$('relinkInline').hidden]),[false,0,false])
 })
 await run(b,'保存空间耗尽、损坏记录隔离和旧项目保留',async p=>{
  await p.evaluate(()=>localStorage.setItem(key,JSON.stringify({active:1,projects:[{bad:1},sample()]})))
  await p.reload()
  await p.evaluate(()=>{project().due='明天';save()})
  await p.waitForFunction(()=>!dirty)
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem(key)).projects[1]),{bad:1})
  await p.evaluate(()=>{
   Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')}
   project().due='后天';save()
  })
  await p.waitForFunction(()=>$('saved').textContent.includes('未保存'))
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem(key)).projects[0].due),'明天')
 })
 await run(b,'窗口有未关闭的编辑框时禁止覆盖新存档',async(p,open)=>{
  const q=await open()
  await q.click('#manage')
  await p.evaluate(()=>{projects.push(parse('新项目','1 甲','照片'));switchTo(1)})
  await p.waitForFunction(()=>!dirty)
  await q.locator('#contents input').fill('旧窗口')
  await q.getByText('保存名称',{exact:true}).click()
  await q.waitForFunction(()=>dirty&&!queued)
  assert.equal(await q.evaluate(()=>JSON.parse(localStorage.getItem(key)).projects[1].name),'新项目')
  assert.match(await q.innerText('#saved'),/其他窗口/)
 })
 for(const [width,height] of [[1366,768],[390,844]]){
  await run(b,'引导不遮挡、焦点限制和退出 '+width,async p=>{
   await p.click('#tourBtn')
   for(let i=0;i<5;i++){
    await p.waitForTimeout(450)
    const test=await p.evaluate(()=>{
     const r=id=>$(id).getBoundingClientRect(),card=r('tourCard'),spot=r('tourSpot')
     return [card.top>=0&&card.bottom<=innerHeight&&card.left>=0&&card.right<=innerWidth,
       spot.bottom<=card.top||spot.top>=card.bottom||spot.left>=card.right||spot.right<=card.left]
    })
    assert.deepEqual(test,[true,true],'step '+(i+1)+' '+test)
    await p.keyboard.press('Tab')
    assert.ok(await p.evaluate(()=>$('tourCard').contains(document.activeElement)))
    await p.click('#tourNext')
   }
   assert.ok(await p.isHidden('#tourLayer'))
   await p.click('#tourBtn');await p.keyboard.press('Escape')
   assert.ok(await p.evaluate(()=>!document.querySelector('main').inert))
  },{viewport:{width,height}})
 }
 for(const count of [50,500]){
  await run(b,count+' 人三轮收件、整批重选与撤销',async p=>{
   const results=await p.evaluate(n=>{
    const names=Array.from({length:n},(_,i)=>[String(i+1).padStart(3,'0'),'测'+String.fromCharCode(0x4e00+i)])
    const t=parse('多轮',names.map(r=>r.join(' ')).join('\n'),'照片/证件照,报名表')
    projects.push(t);switchTo(1)
    const batch=[],late=[],counts=[]
    for(const [id,name] of names){
     batch.push((+id%2?name+id+'照片':id+'_'+name+'_证件照')+'.jpg')
     if(+id%15===0)batch.push(id+'_'+name+'_照片(1).jpg')
     ;(+id%10===0?late:batch).push('报名表-'+name+'-'+id+'.pdf')
    }
    function check(){counts.push([state.validCount,state.dupCount,state.pending.length,state.missing.length,state.gain.length])}
    addFiles(batch);check()
    addFiles(batch.concat(late.slice(0,2)));check()
    addFiles(late);check()
    $('undo').click();check()
    return counts
   },count)
   const dup=Math.floor(count/15),m=count/10,v=count*2-m
   assert.deepEqual(results,[[v,dup,0,m,count-m],[v+2,dup,0,m-2,2],[count*2,dup,0,0,m-2],[v+2,dup,0,m-2,2]])
  })
 }

 await run(b,'备份恢复、复用名单、相同项目名称与隐私隔离',async p=>{
  await p.evaluate(()=>{
   projects.push(parse('一班','001 甲\n002 乙','照片'));switchTo(1)
   addFiles([new File(['ok'],'001_照片.jpg')])
   window.download=async blob=>window.backupText=await blob.text()
  })
  await p.selectOption('#scope','1')
  await p.fill('#note','个人提醒')
  await p.click('#backup')
  await p.waitForFunction(()=>window.backupText)
  const json=await p.evaluate(()=>backupText)
  const restore=async text=>{
   const ch=p.waitForEvent('filechooser')
   await p.click('#restore')
   await (await ch).setFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(text)})
  }
  await restore(json)
  await p.waitForFunction(()=>projects.length===3)
  assert.deepEqual(await p.evaluate(()=>[$('note').value,project().name,sources.has(project().files[0].id)]),['个人提醒','一班 · 恢复',false])
  await restore(json)
  await p.waitForFunction(()=>projects.length===4)
  assert.equal(await p.evaluate(()=>project().name),'一班 · 恢复 (2)')
  await p.click('#manage')
  await p.getByText('复用名单和材料，新建空项目').click()
  await p.evaluate(()=>addFiles(['001_照片.jpg']))
  assert.doesNotMatch(await p.inputValue('#note'),/个人提醒/)
  const obj=JSON.parse(json)
  obj.files[0].to=[2,0]
  await restore(JSON.stringify(obj))
  await p.waitForFunction(()=>$('toast').textContent.includes('无法识别'))
  assert.equal(await p.evaluate(()=>projects.length),5)
 })
 await run(b,'手写草稿已过期时不直接复制，切换对象互不串内容',async p=>{
  await p.evaluate(()=>{
   projects.push(parse('测试','001 甲\n002 乙\n003 丙','照片'));switchTo(1)
   addFiles(['001_照片.txt'])
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})
  })
  await p.fill('#note','002、003 需要补交')
  await p.selectOption('#scope','1')
  await p.fill('#note','仅乙可见')
  await p.selectOption('#scope','')
  await p.evaluate(()=>addFiles(['002_照片.txt']))
  p.once('dialog',d=>d.dismiss())
  await p.click('#copy')
  assert.equal(await p.inputValue('#note'),'002、003 需要补交')
  assert.equal(await p.evaluate(()=>window.copied),undefined)
  p.once('dialog',d=>d.accept())
  await p.click('#copy')
  assert.doesNotMatch(await p.inputValue('#note'),/002|乙/)
  await p.click('#copy')
  assert.match(await p.evaluate(()=>window.copied),/003/)
 })
 await run(b,'搜索筛选后的格子和手工主件在刷新后保持一致',async p=>{
  await p.evaluate(()=>{
   projects.push(parse('筛选','001 甲\n002 乙\n003 丙','照片'));switchTo(1)
   addFiles(['003_照片.txt','003_照片(1).txt'])
  })
  await p.fill('#search','003')
  await p.locator('#tabs button').last().click()
  await p.locator('#matrix .mx-cell').first().click()
  assert.match(await p.innerText('#caption'),/003/)
  await p.getByText('设为主件',{exact:true}).click()
  await p.waitForFunction(()=>!dirty)
  await p.reload()
  assert.equal(await p.evaluate(()=>state.rows[2].cells[0].files[0]),'003_照片(1).txt')
 })
 await run(b,'粘贴名单校验，材料别名、空表、重复编号、旧进度',async p=>{
  const res=await p.evaluate(()=>{
   const checks=[['01 甲\n1 乙','图'],['a1 甲\nA1 乙','图'],['1 甲','照片/证件照,证件照'],['','图']]
   const rejected=checks.filter(([people,types])=>{try{parse('测试',people,types);return false}catch{return true}})
   const t=parse('名单','班级\t姓名\t学号\n甲\t林晨\tA001\n甲\t陈宁\t002','照片/证件照，报名表')
   t.files=['A001_林晨_证件照.jpg','报名表-林晨-A001.pdf','002_陈宁_照片.jpg','A005_陈宁_报名表.pdf'].map(fileRecord)
   return [rejected.length,analyze(valid(t)).validCount,analyze(t).pending.length]
  })
  assert.deepEqual(res,[4,3,1])
 })

 await run(b,'粘贴路径、原件重新关联、撤销后保持来源',async p=>{
  assert.deepEqual(await p.evaluate(()=>{
   projects.push(parse('目录','001 甲\n002 乙','照片'));switchTo(1)
   addFiles(['文件夹\\001_照片.jpg'])
   addFiles(['002_照片.jpg'])
   addFiles([new File(['a'],'001_照片.jpg',{lastModified:99})])
   $('undo').click()
   const f=project().files[0]
   return [project().files.length,f.path,f.size,f.time,sources.has(f.id),state.validCount]
  }),[1,'文件夹/001_照片.jpg',1,99,true,1])
 })
 await run(b,'默认引导仅首次自动开始、跳过后刷新、手动重播',async p=>{
  await p.evaluate(()=>localStorage.removeItem(tourKey))
  await p.reload()
  // The default test fixture suppresses the automatic tour on navigation.
  await p.evaluate(()=>localStorage.removeItem(tourKey))
  await p.waitForSelector('#tourSkip')
  await p.focus('#tourSkip')
  await p.keyboard.press('Enter')
  await p.waitForSelector('#tourLayer',{state:'hidden'})
  assert.equal(await p.evaluate(()=>localStorage.getItem(tourKey)),'done')
  await p.reload();await p.waitForTimeout(380)
  assert.ok(await p.isHidden('#tourLayer'))
  await p.click('#tourBtn');await p.waitForSelector('#tourLayer')
 })
 await run(b,'超长文件名、特殊字符、重名去向及 250 MB 限制',async p=>{
  const data=await p.evaluate(async()=>{
   const name='李'.repeat(70),type='收据&<甲>'
   projects.push(parse('长文件名','001 '+name,type+',照片'));switchTo(1)
   const huge=new File(['a'],'001_照片.txt')
   Object.defineProperty(huge,'size',{value:251*1024*1024})
   addFiles([huge,new File(['b'],'001_'+type+'.txt')])
   window.download=()=>window.wrote=true
   openExport(project(),state)
   $('contents').querySelector('button.primary').click()
   const paths=Array.from($('contents').querySelectorAll('details p'),e=>e.textContent.split(' → ')[1])
   return [!!window.wrote,$('feedback').textContent.includes('250 MB'),new Set(paths).size,paths.every(path=>path.startsWith('001_'))]
  })
  assert.deepEqual(data,[false,true,2,true])
 })

 await run(b,'24 轮不同次序的收件、同名冲突和缺件清单逐格核对',async p=>{
  const results=await p.evaluate(()=>{
   const failures=[]
   for(let round=1;round<=24;round++){
    let seed=round
    const random=n=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return Math.floor(seed/4294967296*n)}
    const roster=Array.from({length:30},(_,i)=>[String(i+1).padStart(3,'0'),i<2?'王明':'周'+String.fromCharCode(0x5000+i)])
    const kinds=['报名表','照片','承诺书']
    let t=parse('轮次'+round,roster.map(v=>v.join(' ')).join('\n'),'报名表,照片/证件照,承诺书')
    let files=['王明_照片.jpg','999_承诺书.pdf','001_李晓_报名表.pdf','003_004_照片.pdf']
    const expected=roster.map(([id,name])=>kinds.map((kind,j)=>{
     const n=random(4)
     const label=j===1&&random(2)?'证件照':kind
     const stem=[id+'_'+name+'_'+label,label+'-'+name+'-'+id,name+id+label,id+'_'+label][random(4)]
     for(let i=0;i<n;i++)files.push(stem+(i?'（'+i+'）':'')+'.pdf')
     return n
    }))
    for(let i=files.length-1;i>0;i--){
     const j=random(i+1)
     ;[files[i],files[j]]=[files[j],files[i]]
    }
    t.files=files.map(fileRecord)
    let z=analyze(t)
    const observed=z.rows.map(r=>r.cells.map(c=>c.files.length))
    if(JSON.stringify(expected)!==JSON.stringify(observed)||z.pending.length!==4||
     z.missing.length!==expected.filter(row=>row.includes(0)).length||
     z.records.length!==z.validCount+z.dupCount+z.pending.length||
     z.dups.some(([,j,c])=>c.files[0].includes('（')))failures.push(round)
   }
   return failures
  })
  assert.deepEqual(results,[])
 })

}
;(async()=>{const b=await chromium.launch({channel:'chrome',headless:true})
 try{await main(b)}finally{await b.close()}
 console.log(checks+' checks, '+failures+' failures')
 if(failures)process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})
