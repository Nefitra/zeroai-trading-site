import assert from 'node:assert/strict';
import { readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = process.env.PLAYWRIGHT_ROOT
  ? createRequire(path.join(process.env.PLAYWRIGHT_ROOT,'package.json'))
  : createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = await realpath(fileURLToPath(new URL('../',import.meta.url)));
const origin = 'https://zerotrade-preview.invalid';
const approved = new Set([
  '/index.html','/matrix.html','/site.js','/site.css','/status.json',
  '/intelligence/index.html','/intelligence/event-telemetry.js',
  '/intelligence/recovery-telemetry.js','/intelligence/events-snapshot.json',
  '/intelligence/recovery-snapshot.json',
]);
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const browser = await chromium.launch({headless:true});
try {
  for (const [width,height,mobile] of [[1280,900,false],[390,844,true]]) {
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',serviceWorkers:'block'});
    try {
      const page=await context.newPage();
      page.setDefaultTimeout(10000);
      const errors=[], blocked=[], missing=[], requests=[];
      page.on('pageerror', e=>errors.push(e.message));
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin||route.request().method()!=='GET'){
          blocked.push(url.origin);return route.abort();
        }
        let name=url.pathname;
        if(name==='/')name='/index.html';
        if(name==='/intelligence/')name='/intelligence/index.html';
        // Some browsers request an implicit icon on pages without a favicon.
        if(name==='/favicon.ico')return route.fulfill({status:404,body:''});
        if(!approved.has(name)){missing.push(name);return route.fulfill({status:404,body:''});}
        try{
          const target=await realpath(path.resolve(root,'.'+name));
          assert.ok(target.startsWith(root+path.sep));
          const body=await readFile(target);
          requests.push(name);
          return route.fulfill({status:200,body,contentType:types[path.extname(target)],headers:{'cache-control':'no-store'}});
        }catch{
          missing.push(name);return route.fulfill({status:404,body:''});
        }
      });
      // Fixed clock: calendar ending is not source or scientific acceptance.
      await page.clock.setFixedTime(new Date('2026-12-20T09:00:00Z'));
      await page.goto(origin+'/', {waitUntil:'load'});
      const status=page.locator('#status');
      await status.scrollIntoViewIfNeeded();
      const card=status.locator('.technical-progress');
      await card.waitFor({state:'visible'});
      const body=await card.innerText();
      assert.match(body,/84 days and 588 source identities/);
      assert.match(body,/Funding completeness and REST equivalence are not established/);
      assert.match(body,/source substitution is not authorized/);
      assert.match(body,/SOURCE ACCEPTANCE PENDING/);
      assert.match(body,/no selection or live trading is authorized/);
      assert.deepEqual(await status.locator('.status-line').evaluateAll(rows=>rows.slice(-4).map(row=>[row.querySelector('.label').textContent.trim(),row.querySelector('.badge').textContent.trim()])),
        [['Fresh candidate performance','SEALED'],['Historical TEST','LOCKED'],['Selection','NOT EXECUTED'],['Live trading','NO']]);
      assert.equal(await page.locator('#pct').innerText(),'100.0%');
      assert.equal(await page.locator('#matrix .cell').count(),360);
      const geom=await card.evaluate(e=>{
        const r=e.getBoundingClientRect();
        const badge=e.querySelector('.badge').getBoundingClientRect();
        return {left:r.left,right:r.right,viewport:document.documentElement.clientWidth,overflow:e.scrollWidth-e.clientWidth,
          badgeInside:badge.left>=r.left-1&&badge.right<=r.right+1};
      });
      assert.ok(geom.left>=-2&&geom.right<=geom.viewport+2&&geom.overflow<=2&&geom.badgeInside,JSON.stringify(geom));
      const link=page.locator('a[href="matrix.html"]:visible').first();
      await link.click();
      await page.waitForURL(origin+'/matrix.html');
      await page.locator('.episode-cell').first().waitFor({state:'visible'});
      assert.equal(await page.locator('.episode-cell').count(),360);
      await page.locator('#filterArm').selectOption('2');
      await page.locator('#filterCandidate').selectOption('1');
      await page.locator('#filterWindow').selectOption('0');
      assert.equal(await page.locator('#visibleEpisodes').innerText(),'1 / 360 visible');
      await page.locator('.episode-cell:not(.filtered)').click();
      const detail=await page.locator('#episodeDetail').innerText();
      assert.match(detail,/PERFORMANCE SEALED/);
      assert.match(detail,/NONE until 360 \/ 360 complete/);
      assert.ok(requests.includes('/status.json'),'public status snapshot not loaded');
      await page.goto(origin+'/intelligence/',{waitUntil:'load'});
      await page.waitForFunction(()=>document.querySelector('#event-locks')?.textContent?.includes('scientific execution BLOCKED'));
      await page.waitForFunction(()=>/RECENT SNAPSHOT|STALE/.test(document.querySelector('#recovery-state')?.textContent||''));
      assert.match(await page.locator('#event-locks').innerText(),/live trading BLOCKED/);
      assert.ok(requests.includes('/intelligence/events-snapshot.json'));
      assert.ok(requests.includes('/intelligence/recovery-snapshot.json'));
      assert.deepEqual(errors,[],'uncaught browser errors');
      assert.deepEqual(missing,[],'missing or unapproved assets');
      assert.deepEqual(blocked,[],'unexpected outbound requests');
      console.log(JSON.stringify({width,height,calendar:'100% (not source authorization)',sourceGate:'pending',matrixEpisodes:360,filteredEpisodes:1,telemetry:'local committed snapshots',scientificExecution:'blocked',liveTrading:'blocked',technicalCardOverflow:false,outboundRequests:0,status:'pass'}));
    }finally{await context.close();}
  }
}finally{await browser.close();}
