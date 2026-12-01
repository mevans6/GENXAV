import {afterAll, beforeAll, expect, it} from 'vitest';
import {readFile} from 'node:fs/promises';
// @ts-expect-error Local preview uses plain JavaScript.
import {createPreviewServer} from '../scripts/preview-server.mjs';
let server:any, base:string;
beforeAll(async()=>{server=await createPreviewServer({directory:'.'});await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${server.address().port}`});
afterAll(()=>new Promise<void>(r=>server.close(r)));
const blocks=(html:string)=>[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
const plain=(html:string)=>html.replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
const areas=['Charlotte, NC','Concord','Matthews','Cornelius','Fort Mill, SC','Mint Hill','Pineville','Mooresville','Huntersville','Ballantyne','United States'];
it('serves /about from a directory index without changing hosting configuration',async()=>{
 const response=await fetch(base+'/about'),html=await response.text();expect(response.status).toBe(200);expect(response.headers.get('content-type')).toContain('text/html');expect(html).toContain('href="https://genxav.com/about"');expect(html).toContain('29 years');expect(html).toContain('Monday–Friday, 9 AM–5 PM ET');expect(html).toContain('tel:+17042477074');expect(html).toContain('tel:+17143126729');expect(html).not.toContain('<form');
 const graph=blocks(html)[0]['@graph'];const page=graph.find((n:any)=>n['@type']==='AboutPage');expect(page.mainEntity['@id']).toBe('https://genxav.com/#business');expect(graph.some((n:any)=>n['@type']==='Person')).toBe(false);
});
it('links the business, hours, service catalog, and qualified consultation price',async()=>{
 const html=await (await fetch(base+'/')).text(),business=blocks(html)[0];expect(business['@type']).toEqual(['HomeAndConstructionBusiness','ProfessionalService']);expect(business['@id']).toBe('https://genxav.com/#business');expect(business.founder).toBeUndefined();expect(business.areaServed).toEqual(areas);expect(business.openingHoursSpecification.opens).toBe('09:00');expect(business.openingHoursSpecification.closes).toBe('17:00');expect(business.openingHoursSpecification.dayOfWeek).toHaveLength(5);expect(business.hasOfferCatalog.itemListElement).toHaveLength(7);expect(business.priceRange).toContain('further work custom-quoted');expect(business.address).toBeUndefined();expect(business.sameAs).toBeUndefined();expect(business.logo).toBe('https://genxav.com/assets/genxav-logo.png');
});
it('keeps the FAQ schema text identical to the existing visible questions and answers',async()=>{
 const html=await (await fetch(base+'/consulting')).text();const graph=blocks(html)[0]['@graph'],faq=graph.find((n:any)=>n['@type']==='FAQPage'),service=graph.find((n:any)=>n['@type']==='Service');const section=html.match(/<section[^>]*id="faq"[\s\S]*?<\/section>/)![0];const visible=[...section.matchAll(/<article><h3>(.*?)<\/h3><p>(.*?)<\/p><\/article>/g)].map(m=>({question:plain(m[1]),answer:plain(m[2])}));expect(faq.mainEntity).toHaveLength(visible.length);faq.mainEntity.forEach((q:any,i:number)=>{expect(q.name).toBe(visible[i].question);expect(q.acceptedAnswer.text).toBe(visible[i].answer)});expect(service.provider['@id']).toBe('https://genxav.com/#business');expect(service.offers.price).toBe(99);expect(service.offers.priceCurrency).toBe('USD');expect(service.offers.itemOffered.name).toBe('30-minute Zoom consultation');expect(service.offers.description).toContain('quoted separately');
});
it('serves llms.txt as plain text with absolute page links and no private workflow links',async()=>{
 const response=await fetch(base+'/llms.txt'),text=await response.text();expect(response.status).toBe(200);expect(response.headers.get('content-type')).toMatch(/text\/(plain|markdown)/);expect(text).toMatch(/^# Gen X AV\n\n> /);expect(text).toContain('29 years');expect(text).toContain('9 AM–5 PM ET');expect(text).toContain('Charlotte local and onsite work: (704) 247-7074');expect(text).toContain('Nationwide consulting: (714) 312-6729');expect(text).not.toMatch(/\/consulting\/(admin|invitation|ticket|complete)/);for(const match of text.matchAll(/\]\((https:\/\/[^)]+)\)/g)){const url=new URL(match[1]);expect(url.origin).toBe('https://genxav.com');const page=await fetch(base+url.pathname);expect(page.status).toBe(200)}
});
it('keeps personal identity and unknown business details out of public claims',async()=>{
 const html=await readFile('about/index.html','utf8');expect(html).not.toMatch(/TODO\(Matt\)|matt-evans|Matt Evans/);for(const file of ['index.html','consulting.html','about/index.html']){const schemas=JSON.stringify(blocks(await readFile(file,'utf8')));expect(schemas).not.toMatch(/"(aggregateRating|review|award|foundingDate|hasCertification|address|sameAs|founder)"/)}
});
it('makes the About page discoverable in static public navigation',async()=>{
 for(const file of ['index.html','consulting.html','home-automation-troubleshooting-charlotte.html','consulting-av-proposal-review.html','consulting-shell.html']){const html=await readFile(file,'utf8');expect(html.match(/href="\/about">About<\/a>/g)?.length).toBe(3)}
});

it('removes personal name and metadata from all published HTML and AI summaries while preserving contact email',async()=>{
 const {readdir}=await import('node:fs/promises');
 const files=[...(await readdir('.')).filter(f=>f.endsWith('.html')),'about/index.html','llms.txt'];
 for(const file of files){const content=await readFile(file,'utf8');const withoutEmail=content.replace(/matt@genxav\.com/gi,'');expect(withoutEmail,file).not.toMatch(/\bMatt\b|\bEvans\b|matt-evans/i);for(const schema of blocks(content))expect(JSON.stringify(schema),file).not.toContain('"@type":"Person"')}
 expect(await readFile('index.html','utf8')).toContain('mailto:matt@genxav.com');
});
