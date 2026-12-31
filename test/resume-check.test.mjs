import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, readdir, mkdtemp, rm, writeFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  renderResumeCheck, resumeCheckStatus, validateResumeCheck, optionalPaths, sitemapPaths,
  renderResourcesPanel, renderPrivacy, pageEntries,
} from '../scripts/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RC = createRequire(import.meta.url)('../assets/resume-check.js');
const read = (rel) => readFile(path.join(ROOT, rel), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/resume-check.html');
const NOW = new Date('2026-12-05T12:00:00');
const check = (post, res, mode = 'contractor') => RC.analyze(post, res, mode, NOW);
const titles = (list) => list.map((c) => `${c.status}:${c.title}`);

// ---------- the analysis ----------

test('contractor example: knockouts pass, the LO and F-35 gaps show, and "T.O." is a wording mismatch', () => {
  const r = check(RC.EXAMPLES.contractor.posting, RC.EXAMPLES.contractor.resume);
  assert.ok(r.score > 0 && r.score < 75, `score ${r.score}`);
  const k = titles(r.knockouts);
  assert.ok(k.includes('ok:Active Secret clearance required'), k.join(' | '));
  assert.ok(k.includes('ok:U.S. citizenship required'));
  assert.ok(k.includes('ok:Posting asks for 3+ years'));
  assert.ok(k.some((t) => t.startsWith('ok:Education')));
  const missing = r.missing.map((m) => m.display);
  for (const t of ['Low Observable', 'ALIS', 'F-35A']) assert.ok(missing.includes(t), `missing should list ${t}: ${missing.join(', ')}`);
  assert.ok(!r.missing.find((m) => m.display === 'A&P').required, 'A&P is only desired in the posting');
  assert.ok(r.near.some((n) => n.display === 'technical orders' && n.resDisplay === 'T.O.'));
  assert.ok(r.found.some((f) => f.display === 'hazmat'));
  // Equal-opportunity boilerplate never becomes a keyword.
  assert.ok(![...r.missing, ...r.found].some((k) => /race|religion|veteran/i.test(k.display)));
});

test('federal example: specialized experience paragraph, month/year dates and hours per week', () => {
  const r = check(RC.EXAMPLES.federal.posting, RC.EXAMPLES.federal.resume, 'federal');
  assert.ok(r.specialized && !r.specialized.missingParagraph);
  assert.ok(r.specialized.hits > 0 && r.specialized.hits < r.specialized.total);
  assert.ok(r.specialized.missing.includes('briefings'));
  const f = titles(r.format);
  assert.ok(f.includes('warn:Use month and year for every job'), f.join(' | '));
  assert.ok(f.includes('warn:Add hours per week to each job'));
  assert.ok(f.includes('ok:Length'));
  const k = titles(r.knockouts);
  assert.ok(k.includes('warn:Must be able to get a Secret clearance'), k.join(' | '));
  assert.ok(k.includes('info:Questionnaire answers must match your resume'));
});

test('federal mode says so when the posting has no specialized experience paragraph', () => {
  const r = check(RC.EXAMPLES.contractor.posting, RC.EXAMPLES.contractor.resume, 'federal');
  assert.equal(r.specialized.missingParagraph, true);
  assert.match(RC.renderResults(r), /couldn't find a "specialized experience" paragraph/);
});

const CYBER = `Cyber Security Analyst
Required Qualifications:
- Active Secret clearance
- Security+ certification required (DoD 8140)
- 5+ years of experience with RMF, STIGs and ACAS
- Bachelor's degree in a related field
Preferred:
- CISSP
- Splunk experience`;
const CYBER_RES = `ALEX EXAMPLE
alex@example.com | 801-555-0100
EXPERIENCE
ISSO, Example Co - Hill AFB
Jan 2021 - Present
- Ran Nessus scans and applied STIG fixes
- CompTIA Sec+ certified
EDUCATION
A.A.S. Information Systems, 2020
SKILLS
Splunk, PowerShell, Linux`;

test('required certifications: "Sec+" is a wording mismatch for Security+, a missing one is a knockout', () => {
  const r = check(CYBER, CYBER_RES);
  const k = titles(r.knockouts);
  assert.ok(k.includes('warn:Required: Security+'), k.join(' | '));
  assert.ok(k.includes('bad:Required: DoD 8140'));
  assert.ok(k.includes('bad:Active Secret clearance required'));
  assert.ok(k.includes("bad:Education: bachelor's degree"));
  assert.ok(r.near.some((n) => n.display === 'ACAS' && n.resDisplay === 'Nessus'));
  assert.ok(r.missing.find((m) => m.display === 'RMF').required);
  assert.ok(!r.missing.find((m) => m.display === 'CISSP').required);
});

test('format checks catch an SSN, garbled PDF text, columns and a date of birth', () => {
  const res = CYBER_RES.replace('801-555-0100', '801-555-0100 | SSN 123-45-6789 | DOB 1/2/1990')
    + '\nâ€¢ Linux\nTools        Splunk        PowerShell\nA        B\nC        D\nE        F\nG        H';
  const f = titles(check(CYBER, res).format);
  for (const t of ['bad:Remove your Social Security number', 'bad:Remove your date of birth', 'bad:Some characters came through garbled', 'warn:Looks like columns or tables']) {
    assert.ok(f.includes(t), `${t}: ${f.join(' | ')}`);
  }
});

test('years of experience: overlapping jobs count once, education dates do not count', () => {
  const post = 'Mechanic\nBasic Qualifications:\n- 6+ years of aircraft maintenance experience required\n- Hydraulics and avionics troubleshooting\n- Hydraulics, avionics and wiring';
  const res = 'SAM\nsam@example.com 801-555-0101\nEXPERIENCE\nMechanic A\nJan 2020 - Dec 2023\nMechanic B (part time)\nJan 2022 - Dec 2023\nEDUCATION\nTech school\nJan 2010 - Dec 2019\nSKILLS\nHydraulics';
  const r = check(post, res);
  assert.ok(Math.abs(r.years - 4) < 0.1, `years ${r.years}`);
  assert.ok(titles(r.knockouts).includes('warn:Posting asks for 6+ years'));
});

test('a posting with no requirements still says there are no obvious knockouts', () => {
  const post = 'Warehouse helper\nWhat you will do:\n- Load trucks and move pallets with a forklift\n- Keep inventory records in Excel\n- Forklift and inventory counts every day';
  const r = check(post, CYBER_RES);
  assert.equal(r.knockouts[0].title, 'No obvious knockouts found');
});

test('too little text gets a plain error, not a result', () => {
  assert.equal(check('short', CYBER_RES).error, 'Paste the full job posting first.');
  assert.equal(check(CYBER, 'short').error, 'Paste your resume text too.');
});

test('pasted text is cleaned: curly quotes, dashes and non-breaking spaces', () => {
  assert.equal(RC.clean('5–year “plan” it’s\r\n'), '5-year "plan" it\'s\n');
});

test('results HTML escapes pasted text and has nothing the CSP would block', () => {
  const evil = CYBER + '\n- <img src=x onerror=alert(1)> "<script>alert(2)</script>" XSSACR <b>RMF</b>';
  const html = RC.renderResults(check(evil, CYBER_RES + '\n<svg onload=alert(3)>', 'federal'));
  assert.ok(!/<(img|script|svg onload|b>)/i.test(html), 'raw markup from the paste');
  assert.ok(!/\son[a-z]+=/i.test(html), 'inline event handler');
  assert.ok(!/\sstyle=/i.test(html), 'style attribute');
});

test('every dictionary term has a label, a known category and lowercase aliases', () => {
  const cats = new Set(['cert', 'program', 'skill', 'tool']);
  for (const t of RC.TERMS) {
    assert.ok(t.label && cats.has(t.cat), t.label);
    for (const { a } of t.aliases) assert.equal(a, a.toLowerCase(), `${t.label}: ${a}`);
  }
});

// ---------- the page and the preview switch ----------

const withStatus = (status) => ({ ...site, resumeCheck: { status } });

test('site.json ships the checker in preview, and the switch only accepts off, preview or live', () => {
  assert.equal(resumeCheckStatus(site), 'preview');
  assert.deepEqual(validateResumeCheck(site), []);
  assert.equal(validateResumeCheck(withStatus('on')).length, 1);
  assert.equal(resumeCheckStatus({}), 'off');
});

test('preview page: noindex and a test-version note; live page: neither', () => {
  const preview = renderResumeCheck(withStatus('preview'), template);
  assert.match(preview, /<meta name="robots" content="noindex">/);
  assert.match(preview, /Test version/);
  const live = renderResumeCheck(withStatus('live'), template);
  assert.ok(!/noindex|Test version/.test(live));
  for (const html of [preview, live]) {
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
    assert.ok(!/\{\{\w+\}\}/.test(html));
    assert.match(html, /<link rel="canonical" href="https:\/\/workathill\.com\/resume-check\/">/);
    assert.match(html, /<script src="\.\.\/assets\/resume-check\.js" defer><\/script>/);
    assert.ok(!/\sstyle="|\son[a-z]+="/i.test(html));
  }
});

test('the page states the USAJOBS two-page rule with an official source', () => {
  assert.match(template, /September 27, 2025/);
  const src = template.match(/<a class="src" href="([^"]+)" target="_blank" rel="noopener">/);
  assert.ok(src && /^https:\/\/[a-z.]+\.gov\//.test(src[1]), 'USAJOBS help link');
});

test('only "live" adds the page to the sitemap, site search, Resume tab and privacy link', () => {
  const base = { hill: { name: 'Hill AFB', state: 'UT', path: '/' } };
  assert.ok(!sitemapPaths(base, [], null, [], null, optionalPaths(withStatus('preview'))).includes('/resume-check/'));
  assert.ok(sitemapPaths(base, [], null, [], null, optionalPaths(withStatus('live'))).includes('/resume-check/'));
  assert.ok(!pageEntries([], {}).some((p) => p.path === 'resume-check/'));
  assert.ok(pageEntries([], { resumeCheckLive: true }).some((p) => p.path === 'resume-check/'));
  assert.ok(!renderResourcesPanel([]).includes('resume-check/'));
  assert.match(renderResourcesPanel([], './', true), /<a href="\.\/resume-check\/">Check it against a job posting<\/a>/);
});

test('privacy page: no checker note when off, an unlinked note in preview, a link when live', async () => {
  const tpl = await read('templates/privacy.html');
  assert.ok(!renderPrivacy(withStatus('off'), tpl).includes('Resume checker'));
  const preview = renderPrivacy(withStatus('preview'), tpl);
  assert.match(preview, /Resume checker:<\/strong> the job posting and resume you paste/);
  assert.ok(!preview.includes('href="../resume-check/"'));
  assert.match(renderPrivacy(withStatus('live'), tpl), /href="\.\.\/resume-check\/"/);
});

function runBuild(outDir, siteFile) {
  return new Promise((resolve) => {
    const args = [path.join(ROOT, 'scripts/build.mjs'), '--no-careers', '--no-events', '--out', outDir];
    if (siteFile) args.push('--site', siteFile);
    const child = spawn(process.execPath, args, { env: { ...process.env, USAJOBS_API_KEY: '', USAJOBS_EMAIL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => resolve({ code, out }));
  });
}
async function htmlFiles(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await htmlFiles(p)));
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

test('preview build: /resume-check/ exists, but no other page links to it', async () => {
  const out = await mkdtemp(path.join(tmpdir(), 'wah-rc-'));
  try {
    const r = await runBuild(out);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /wrote \/resume-check\/ \(preview\)/);
    assert.ok((await stat(path.join(out, 'resume-check', 'index.html'))).isFile());
    assert.ok(!(await readFile(path.join(out, 'sitemap.xml'), 'utf8')).includes('resume-check'));
    for (const file of await htmlFiles(out)) {
      if (file.includes(`${path.sep}resume-check${path.sep}`)) continue;
      assert.ok(!(await readFile(file, 'utf8')).includes('resume-check/'), `${path.relative(out, file)} links to the preview`);
    }
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('live build: in the sitemap, and the home page Resume tab links to it', async () => {
  const out = await mkdtemp(path.join(tmpdir(), 'wah-rc-live-'));
  const siteFile = path.join(out, 'site.json');
  try {
    await writeFile(siteFile, JSON.stringify(withStatus('live')));
    const r = await runBuild(path.join(out, 'dist'), siteFile);
    assert.equal(r.code, 0, r.out);
    assert.match(await readFile(path.join(out, 'dist', 'sitemap.xml'), 'utf8'), /https:\/\/workathill\.com\/resume-check\//);
    const home = await readFile(path.join(out, 'dist', 'index.html'), 'utf8');
    assert.match(home, /href="\.\/resume-check\/"/);
    assert.ok(!(await readFile(path.join(out, 'dist', 'resume-check', 'index.html'), 'utf8')).includes('noindex'));
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

// ---------- real-world pastes (Dec 30, 2026) ----------
const fixture = (name) => read(`test/fixtures/resume-check/${name}`);
const WG_POSTING = await fixture('usajobs-893069900.txt'); // a real Hill WG-10 announcement, pasted whole (public)
const CREW_CHIEF = await fixture('resume-crew-chief.txt'); // invented resume of a strong fit
const NOW30 = new Date('2026-12-30T12:00:00');

test('a whole USAJOBS announcement: keywords come from Duties and Qualifications, not the paperwork', () => {
  const r = RC.analyze(WG_POSTING, CREW_CHIEF, 'federal', NOW30);
  const all = [...r.missing, ...r.near, ...r.found].map((k) => k.display);
  for (const junk of ['PCS', 'TDY', 'CONUS', 'IAW', 'JTR', 'SF-50', 'SF-15', 'VEOA', 'VRA', 'VOW', 'PPP', 'MSP', 'ICTAP', 'NAF', 'ART', 'ARTs', 'X-118C', 'NOT', 'MUST', 'JOB', 'DUTIES']) {
    assert.ok(!all.includes(junk), `${junk} is paperwork, not a keyword: ${all.join(', ')}`);
  }
  for (const junk of ['resume', 'application', 'submit', 'click', 'agency', 'rated', 'military spouses', 'standards handbook']) {
    assert.ok(!all.includes(junk), `"${junk}" isn't a skill: ${all.join(', ')}`);
  }
  assert.ok(r.score >= 60, `a strong fit should not look filtered out: ${r.score}`);
  for (const t of ['technical orders', 'hydraulic', 'landing gear', 'troubleshooting']) assert.ok(r.found.some((k) => k.display === t), `${t} found`);
});

test('a trade (WG) announcement: the job elements are checked when there is no specialized experience paragraph', () => {
  const r = RC.analyze(WG_POSTING, CREW_CHIEF, 'federal', NOW30);
  assert.equal(r.specialized.elements, true);
  assert.ok(!r.specialized.missingParagraph);
  assert.match(r.specialized.tokens.map((t) => t.t).join(''), /^Knowledge of the make-up/);
  assert.ok(r.specialized.hits > 10, `${r.specialized.hits}/${r.specialized.total}`);
  const html = RC.renderResults(r);
  assert.match(html, /<h2>Job Elements: \d+% Covered<\/h2>/);
  assert.match(html, /Trade \(WG\) jobs list job elements/);
  assert.ok(titles(r.knockouts).includes('ok:Must be able to get a Secret clearance'));
});

const CONTRACTOR_STYLE = `Aircraft Structures Technician 2
United States-Utah-Clearfield
CLEARANCE TYPE: Secret
RELOCATION ASSISTANCE: Relocation assistance may be available

Description
We build and modernize aircraft for the nation. Our people bring bold ideas, curiosity and courage to every program, every day.

Essential Functions:
Read and understand blueprints and work instructions
Drill, countersink, rivet and fasten structural assemblies using calibrated tools
Measure parts with micrometers and calipers to verify dimensions
Use appropriate PPE on the shop floor

Basic Qualifications:
High School Diploma or GED and 2 years of structures experience in an aerospace, automotive, military, manufacturing and/or maintenance environment
Must have the ability to obtain and maintain a U.S. Government Secret level clearance within a reasonable period. U.S. Citizenship required for clearance.

Preferred Qualifications:
Experience in aerospace manufacturing
Ability to read schematics, assembly drawings and technical manuals

#MPR
#LI-Onsite

Insights from previous hires
Top skills
Aircraft Maintenance
Aircraft Systems
Similar jobs
Aircraft Structures Mechanic 1
Aircraft Structures Mechanic 3`;

test('a contractor page copied whole: no recruiter tags, no comma-glued phrases, no "similar jobs" clutter, U.S. clearance wording read right', () => {
  const r = RC.analyze(CONTRACTOR_STYLE, CREW_CHIEF, 'contractor', NOW30);
  const all = [...r.missing, ...r.near, ...r.found].map((k) => k.display);
  for (const junk of ['MPR', 'LI-Onsite', 'aerospace automotive', 'automotive military', 'military manufacturing', 'high school', 'school diploma', 'government secret', 'relocation assistance']) {
    assert.ok(!all.includes(junk), `${junk}: ${all.join(', ')}`);
  }
  assert.ok(!r.found.some((k) => k.display === 'Aircraft Maintenance'), '"Top skills" under the posting is not part of it');
  assert.ok(titles(r.knockouts).includes('ok:Must be able to get a Secret clearance'), titles(r.knockouts).join(' | '));
  for (const t of ['micrometers', 'PPE']) assert.ok(r.missing.some((k) => k.display === t), `${t} is a real gap`);
});

test('a resume pasted from a PDF: ligatures and bullet glyphs are flagged, and words still match', () => {
  const pdf = CREW_CHIEF.replace(/fl/g, 'ﬂ').replace(/fi/g, 'ﬁ').replace(/^- /gm, '\uF0B7 ');
  const r = RC.analyze(WG_POSTING, pdf, 'federal', NOW30);
  assert.ok(titles(r.format).includes('warn:Some letters came through as special characters'));
  assert.ok(r.found.some((k) => k.display === 'flight control'), 'ﬂight still matches flight');
  const plain = RC.analyze(WG_POSTING, CREW_CHIEF, 'federal', NOW30);
  assert.ok(!titles(plain.format).some((t) => /special characters/.test(t)), 'a clean paste is not flagged');
});
