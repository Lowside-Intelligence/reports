// Collects new and changed reports from lowside.io and rewrites the README. Run by .github/workflows/update.yaml.
// Everything it reads is checked, and it only ever downloads PDFs from lowside.io.
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';

const LIST = process.env.LIST || 'https://lowside.io/blog/reports.json';
const CATEGORIES = ['Threat reports', 'Threat alerts', 'Threat actors', 'Research'];
const get = async (url, max) => {
  const r = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(60000)});
  if (!r.ok) throw Error(`${url} answered ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > max) throw Error(`${url} is too big`);
  return b;
};
const list = JSON.parse(await get(LIST, 1e6));
if (!Array.isArray(list) || !list.length || list.length > 2000) throw Error('the list of reports is not usable');
for (const r of list) {
  if (!/^[a-z0-9-]{1,120}$/.test(r.slug) || typeof r.title !== 'string' || !r.title || r.title.length > 300 || !CATEGORIES.includes(r.category)
    || !/^\d{4}-\d\d-\d\d$/.test(r.date) || !/^https:\/\/lowside\.io\/assets\/pdf\/lowside-[a-z0-9-]+\.pdf$/.test(r.pdf)) throw Error('a report in the list is not usable');
  r.file = `${r.category.toLowerCase().replace(/ /g, '-')}/${r.date.slice(0, 4)}/lowside-${r.slug}.pdf`;
}
list.sort((a, b) => b.date.localeCompare(a.date));
// .reports.json remembers which version of each PDF is here, so unchanged ones aren't downloaded again.
const have = JSON.parse(await readFile('.reports.json', 'utf8').catch(() => '{}'));
for (const r of list) {
  if (have[r.file] === r.pdf) continue;
  const pdf = await get(r.pdf, 8e6);
  if (pdf.subarray(0, 5).toString() !== '%PDF-' || !pdf.subarray(-64).includes('%%EOF')) throw Error(`${r.pdf} is not a PDF`);
  await mkdir(dirname(r.file), {recursive: true}); await writeFile(r.file, pdf);
  have[r.file] = r.pdf;
  console.log('saved', r.file);
}
await writeFile('.reports.json', JSON.stringify(have, null, 1) + '\n');
const md = s => s.replace(/[\r\n]+/g, ' ').replace(/([\\`*_[\]<>|#])/g, '\\$1');
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'});
const sections = CATEGORIES.filter(c => list.some(r => r.category === c)).map(c => `## ${c}\n\n| Date | Report | Online |\n| --- | --- | --- |\n${list.filter(r => r.category === c).map(r => `| ${day(r.date)} | [${md(r.title)}](${r.file}) | [Read](https://lowside.io/blog/${r.slug}/) |`).join('\n')}`);
await writeFile('README.md', `# Lowside Intelligence reports

Public cyber threat reporting from [Lowside Intelligence](https://lowside.io), as PDFs. Read them online at [lowside.io/blog](https://lowside.io/blog/).

Everything here is **TLP:CLEAR** and may be shared freely. Reporting on recent incidents can change, so check the online version for the latest.

${sections.join('\n\n')}
`);
