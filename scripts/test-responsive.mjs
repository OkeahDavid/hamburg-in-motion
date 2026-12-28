import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const port=3099, base="http://127.0.0.1:"+port;
const network=JSON.parse(await readFile("src/data/network.json","utf8"));
const sample=new Date(Date.parse(network.metadata.start)+7*86400000+11*3600000);
const server=spawn(process.execPath,["dist/server/start.js"],{env:{...process.env,PORT:String(port)},stdio:"inherit"});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let browser;
const pages=["overview","tracker","network","ridership","analytics","predict","reach","mcp"];
const screenshots="responsive-screenshots";
// Use a neutral placeholder raster tile; responsiveness tests must not depend
// on external map services. Real route geometry and trip data remain intact.
const tile=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvyFAAAAABJRU5ErkJggg==","base64");
async function checkOverflow(page,description){
  await page.locator("main h1").waitFor();
  const dims=await page.evaluate(()=>({
    viewport:document.documentElement.clientWidth,body:document.body.scrollWidth,
    root:document.documentElement.scrollWidth,
    page:document.querySelector("#page").scrollWidth,
    offenders:Array.from(document.querySelectorAll("main .content, main .panel, main .titlebar, main .metrics, main .radar-layout, main .radar-toolbar, main .select-row")).map(el=>({class:el.className,width:el.scrollWidth,client:el.clientWidth})).filter(el=>el.width>el.client+2)
  }));
  assert.ok(dims.root<=dims.viewport+1&&dims.body<=dims.viewport+1&&dims.page<=dims.viewport+1,description+" page overflow: "+JSON.stringify(dims));
  assert.deepEqual(dims.offenders,[],description+" content overflow");
  console.log(description,"fits",dims.viewport,"px");
}
try{
  for(let i=0;i<60;i++){try{if((await fetch(base+"/api/health")).ok)break}catch{}await wait(250);if(i===59)throw Error("Server failed to start")}
  browser=await chromium.launch({...(process.env.RESPONSIVE_CHROME_CHANNEL?{channel:process.env.RESPONSIVE_CHROME_CHANNEL}:{}),args:["--disable-webgl"]});
  await mkdir(screenshots,{recursive:true});
  for(const [width,height] of [[320,740],[390,844],[430,932],[768,1024],[1440,940]]){
    const mobile=width<=900;
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile});
    const page=await context.newPage(),errors=[];
    page.on("pageerror",error=>errors.push(String(error)));
    await page.route("https://tile.openstreetmap.org/**",route=>route.fulfill({contentType:"image/png",body:tile}));
    await page.route("https://tiles.openfreemap.org/**",route=>route.abort());
    await page.clock.setFixedTime(sample);
    await page.goto(base+"/#overview");
    await page.locator("main h1").waitFor();
    for(const section of pages){
      if(mobile){
        await page.locator("#mobile-nav-toggle").tap();
        assert.equal(await page.locator("#mobile-nav-toggle").getAttribute("aria-expanded"),"true");
        await page.locator("#nav [data-page='"+section+"']").tap();
        assert.equal(await page.locator("#mobile-nav-toggle").getAttribute("aria-expanded"),"false");
        assert.ok(!(await page.locator("#nav").isVisible()));
      }else await page.locator("#nav [data-page='"+section+"']").click();
      assert.equal(await page.locator("#nav [data-page='"+section+"']").getAttribute("aria-current"),"page");
      await checkOverflow(page,width+" / "+section);
      if(section==="tracker"){
        await page.locator("#radar-loading").waitFor({state:"hidden"});
        assert.ok(await page.locator(".radar-marker").count()>0,"Schedule markers loaded");
        const train=page.locator(".radar-list-item").first();
        await train.click();
        await page.locator(".radar-detail").waitFor();
        if(width<=800){
          const card=page.locator("#radar-mobile-card");
          assert.ok(await card.isVisible(),"Selected journey card visible on map");
          await card.locator(".radar-mobile-follow").tap();
          assert.equal(await card.locator(".radar-mobile-follow").innerText(),"Stop following");
          await card.locator(".radar-mobile-follow").tap();
          assert.equal(await card.locator(".radar-mobile-follow").innerText(),"Follow train");
          await checkOverflow(page,width+" / selected train");
          if(width===390)await page.screenshot({path:screenshots+"/mobile-tracker.png"});
          await card.locator(".radar-mobile-details").tap();
          assert.ok(await page.locator(".radar-detail").isVisible());
          await page.locator(".radar-close").tap();
          assert.ok(!(await card.isVisible()),"Card dismissed with selection");
        }else assert.ok(!(await page.locator("#radar-mobile-card").isVisible()),"Desktop keeps existing inspector");
        const filter=page.locator("[data-radar-line]").first();
        await filter.click();
        assert.equal(await filter.getAttribute("aria-pressed"),"false");
      }
      if(section==="overview"&&width===390)await page.screenshot({path:screenshots+"/mobile-overview.png",fullPage:true});
      if(section==="analytics"&&width===390)await page.screenshot({path:screenshots+"/mobile-reliability.png",fullPage:true});
    }
    if(mobile){
      await page.locator("#mobile-nav-toggle").tap();
      await page.locator("#mobile-data").tap();
      assert.ok(await page.locator("#data-dialog").isVisible());
      await page.locator("#close-data").tap();
    }
    assert.deepEqual(errors,[],width+" browser errors");
    await context.close();
  }
}finally{
  await browser?.close();
  server.kill();
}
