/* Work At Hill: resume screen checker (/resume-check/).
 *
 * Someone pastes a job posting and their resume; the page shows a keyword match score, likely
 * knockouts (clearance, citizenship, years, degree, required certifications), wording mismatches,
 * the federal "specialized experience" paragraph word by word, and format problems.
 *
 * Privacy: everything runs here in the browser. The posting and resume are never sent anywhere.
 * The only analytics event is "resume_check" with the job kind (contractor or federal).
 *
 * The analysis (ResumeCheck.analyze) has no DOM code, so Node tests load this file with require().
 * The page wiring at the bottom only runs in a browser.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ResumeCheck = api;
  if (typeof document !== 'undefined') api.mount(document);
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

/* ---------- helpers ---------- */
const h = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Normalizes pasted text: line endings, dashes, curly quotes and odd spaces. */
function clean(t) {
  return (t || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[‐-―−]/g, '-')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[   ]/g, ' ')
    // PDF copies: ligatures (ﬁ, ﬂ) become plain letters and private-use bullet glyphs become "•", so words still match.
    .replace(/[\uFB00-\uFB06]/g, (c) => c.normalize('NFKC'))
    .replace(/[\uE000-\uF8FF]/g, '•');
}
/** Characters a PDF copy leaves behind that screening software can misread: ligatures, private-use glyphs, "(cid:12)". */
const PDF_ODD = /[\uFB00-\uFB06\uE000-\uF8FF]|\(cid:\d+\)/;
function phraseRe(p) {
  const plural = /[a-z]$/i.test(p) ? "(?:s|es|'s)?" : '';
  return new RegExp('(?<![a-z0-9])' + reEsc(p).replace(/\s+/g, '\\s+') + plural + '(?![a-z0-9])', 'i');
}
function stem(w) {
  w = w.toLowerCase();
  if (w.length <= 3) return w;
  if (/ies$/.test(w) && w.length > 4) w = w.slice(0, -3) + 'y';
  else if (/(ss|us|is)$/.test(w)) { /* keep */ }
  else if (/ing$/.test(w) && w.length > 5) { w = w.slice(0, -3); if (/([bdgmnprt])\1$/.test(w)) w = w.slice(0, -1); }
  else if (/ed$/.test(w) && w.length > 4) { w = w.slice(0, -2); if (/([bdgmnprt])\1$/.test(w)) w = w.slice(0, -1); }
  else if (/(ches|shes|xes|sses)$/.test(w)) w = w.slice(0, -2);
  else if (/s$/.test(w)) w = w.slice(0, -1);
  if (w.length > 4 && /e$/.test(w)) w = w.slice(0, -1);
  return w;
}
const WORD_RE = /[a-z][a-z0-9+#]*(?:['-][a-z0-9]+)*/g;
const words = (t) => (t.toLowerCase().match(WORD_RE) || []);

const STOP = new Set((
  'a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other our ours out over own same she should so some such than that the their theirs them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours ' +
  'able ability abilities across additional applicant applicants apply applying approximately area areas around assigned assist assists based benefit benefits best candidate candidates career careers company competitive complete conditions consider considered current daily day days demonstrated description desire desired duties duty effectively employee employees employer employment ensure environment equivalent etc excellent existing experience experiences experienced field following full function functions good great help highly hire hiring including include includes individual job jobs join key knowledge level levels like location looking made make manner may meet meets minimum must need needed needs new one opportunity opportunities other others part perform performs performing person plus position positions preferred primary provide provides providing qualification qualifications qualified related relevant require required requirement requirements requires responsibilities responsibility responsible role salary skills skill strong success successful support supports team teams time tasks task three two four five type upon use used using various well within without work working works year years yrs per week weeks hour hours month months please shall least next lower specialized defined federal service example examples qualify qualifying grade grades degree degrees seeking ' +
  'equal race color religion sex sexual national origin disability disabilities veteran veterans status gender identity orientation age genetic pregnancy protected marital law laws regard accommodation accommodations applicable ' +
  // How-to-apply words from job announcements (Dec 30, 2026): never a skill to add to a resume.
  'resume resumes application applications submit submitted submitting receive received agency agencies rated rating ratings click questionnaire announcement announcements vacancy vacancies position positions consideration eligibility eligible qualified qualify documents document documentation provide provided spouse spouses military personnel incumbent register registered selective service probationary trial period incentive incentives authorized business citizenship change changes high completion defined needs obtain maintain approved course relocation assistance travel shift shifts weekend weekends night nights school diploma government special access reasonable variety accordance handbook family overhaul standards standard evaluated basis elements element competencies ' +
  'hill afb air force base utah ogden layton clearfield roy ut lockheed martin northrop grumman boeing raytheon leidos saic jacobs bae'
).split(/\s+/));

/* ---------- keyword dictionary (Hill AFB and defense) ---------- */
// [label, aliases (lowercase), category]
const TERMS = [
  // certifications and licenses
  ['Security+', ['security+', 'security plus', 'sec+', 'comptia security+'], 'cert'],
  ['Network+', ['network+', 'net+', 'comptia network+'], 'cert'],
  ['CompTIA A+', ['comptia a+', 'a+ certification', 'a+ certified'], 'cert'],
  ['CISSP', ['cissp'], 'cert'],
  ['CCNA', ['ccna'], 'cert'],
  ['IAT Level II', ['iat level ii', 'iat level 2', 'iat ii', 'iat-ii'], 'cert'],
  ['DoD 8570/8140', ['dod 8570', 'dod 8140', '8570', '8140'], 'cert'],
  ['PMP', ['pmp', 'project management professional'], 'cert'],
  ['Six Sigma', ['six sigma', 'lean six sigma', '6 sigma', 'green belt', 'black belt'], 'cert'],
  ['FAA A&P', ['a&p', 'a & p', 'faa a&p', 'airframe and powerplant', 'airframe & powerplant'], 'cert'],
  ['NDT/NDI Level II', ['ndt level ii', 'ndi level ii', 'level ii ndt', 'level ii ndi', 'level 2 ndt', 'nas 410', 'nas410'], 'cert'],
  ['AS9100', ['as9100', 'as 9100', 'as9100d'], 'cert'],
  ['ISO 9001', ['iso 9001', 'iso9001'], 'cert'],
  ['OSHA 10/30', ['osha 10', 'osha 30', 'osha-10', 'osha-30'], 'cert'],
  ['CDL', ['cdl', 'commercial driver'], 'cert'],
  // aircraft and programs at or near Hill
  ['F-35', ['f-35', 'f35', 'f-35a', 'lightning ii', 'joint strike fighter', 'jsf'], 'program'],
  ['F-16', ['f-16', 'f16', 'fighting falcon'], 'program'],
  ['F-22', ['f-22', 'f22', 'raptor'], 'program'],
  ['A-10', ['a-10', 'a10', 'thunderbolt ii', 'warthog'], 'program'],
  ['C-130', ['c-130', 'c130', 'hercules'], 'program'],
  ['KC-135', ['kc-135', 'kc135'], 'program'],
  ['KC-46', ['kc-46', 'kc46'], 'program'],
  ['T-38', ['t-38', 't38'], 'program'],
  ['T-7A', ['t-7a', 't-7', 'red hawk'], 'program'],
  ['B-52', ['b-52', 'b52'], 'program'],
  ['MQ-9', ['mq-9', 'mq9', 'reaper'], 'program'],
  ['Sentinel / GBSD', ['sentinel', 'gbsd', 'lgm-35'], 'program'],
  ['Minuteman III / ICBM', ['minuteman', 'icbm', 'lgm-30'], 'program'],
  // aircraft maintenance and trades
  ['Low observable (LO)', ['low observable', 'low-observable', 'lo coatings', 'lo maintenance', 'lo restoration', 'lo repair'], 'skill'],
  ['Composites', ['composite', 'composites', 'composite repair', 'advanced composites'], 'skill'],
  ['Coatings / paint', ['coatings', 'coating', 'paint', 'painting', 'primer', 'primers', 'topcoat', 'topcoats'], 'skill'],
  ['Corrosion control', ['corrosion control', 'corrosion'], 'skill'],
  ['Sealants', ['sealant', 'sealants', 'sealing'], 'skill'],
  ['Sheet metal / structural repair', ['sheet metal', 'structural repair', 'aircraft structures'], 'skill'],
  ['NDI / NDT', ['ndi', 'ndt', 'non-destructive', 'nondestructive', 'non-destructive inspection'], 'skill'],
  ['Hydraulics', ['hydraulic', 'hydraulics'], 'skill'],
  ['Pneumatics', ['pneumatic', 'pneumatics'], 'skill'],
  ['Avionics', ['avionics'], 'skill'],
  ['Wiring / electrical', ['wiring', 'wire harness', 'wire harnesses', 'electrical'], 'skill'],
  ['Blueprints / drawings', ['blueprint', 'blueprints', 'engineering drawings', 'technical drawings', 'schematics'], 'skill'],
  ['Technical orders', ['technical order', 'technical orders', 't.o.', 't.o.s', "t.o.'s"], 'skill'],
  ['Torque / precision tools', ['torque', 'micrometer', 'micrometers', 'calipers', 'precision measuring'], 'skill'],
  ['FOD prevention', ['fod', 'foreign object'], 'skill'],
  ['Hazmat', ['hazmat', 'hazardous material', 'hazardous materials', 'hazardous waste'], 'skill'],
  ['PPE', ['ppe', 'personal protective equipment', 'respirator'], 'skill'],
  ['Aircraft maintenance', ['aircraft maintenance', 'aviation maintenance', 'aerospace maintenance'], 'skill'],
  ['Depot / MRO', ['depot maintenance', 'depot', 'mro', 'pdm'], 'skill'],
  ['Quality inspection', ['quality assurance', 'quality control', 'qa', 'qc'], 'skill'],
  ['Lean / 5S', ['lean', '5s', 'kaizen', 'continuous improvement'], 'skill'],
  ['Root cause analysis', ['root cause', 'rca', '8d', 'corrective action'], 'skill'],
  ['Machining / CNC', ['cnc', 'machining', 'machinist', 'lathe'], 'skill'],
  ['Welding', ['welding', 'welder', 'tig welding', 'mig welding'], 'skill'],
  ['Forklift', ['forklift', 'fork lift'], 'skill'],
  ['MIL-STD / MIL-SPEC', ['mil-std', 'mil-spec', 'mil spec', 'milspec'], 'skill'],
  ['GD&T', ['gd&t', 'geometric dimensioning'], 'skill'],
  // engineering, program and logistics
  ['Systems engineering', ['systems engineering', 'mbse', 'model-based systems engineering'], 'skill'],
  ['Requirements management', ['requirements management', 'requirements analysis', 'ibm doors', 'doors next'], 'skill'],
  ['Configuration management', ['configuration management'], 'skill'],
  ['Test & evaluation', ['test and evaluation', 't&e', 'flight test', 'verification and validation', 'v&v'], 'skill'],
  ['Reliability / FMEA', ['fmea', 'fmeca', 'reliability', 'maintainability'], 'skill'],
  ['Logistics / supply chain', ['logistics', 'supply chain', 'procurement', 'inventory'], 'skill'],
  ['Program / project management', ['program management', 'project management', 'earned value', 'evm', 'integrated master schedule'], 'skill'],
  ['Cost / budget analysis', ['budget', 'budgets', 'cost estimating', 'cost analysis', 'financial analysis'], 'skill'],
  ['Contracts / acquisition', ['contract management', 'dfars', 'federal acquisition regulation', 'acquisition'], 'skill'],
  ['Customer service', ['customer service'], 'skill'],
  ['Data entry', ['data entry'], 'skill'],
  ['Scheduling', ['scheduling'], 'skill'],
  // cyber and IT
  ['Cybersecurity', ['cybersecurity', 'cyber security', 'information assurance'], 'skill'],
  ['RMF', ['rmf', 'risk management framework'], 'skill'],
  ['NIST 800-171', ['nist 800-171', 'nist sp 800-171', '800-171'], 'skill'],
  ['CMMC', ['cmmc'], 'skill'],
  ['ITAR / export control', ['itar', 'export control', 'export-controlled'], 'skill'],
  ['STIGs', ['stig', 'stigs'], 'skill'],
  ['ACAS / Nessus', ['acas', 'nessus', 'tenable'], 'tool'],
  ['PowerShell', ['powershell'], 'tool'],
  ['Group Policy', ['group policy', 'gpo'], 'skill'],
  ['eMASS', ['emass'], 'tool'],
  ['Networking', ['tcp/ip', 'networking', 'routers', 'lan/wan'], 'skill'],
  ['DevSecOps', ['devsecops', 'devops', 'ci/cd'], 'skill'],
  ['Agile / Scrum', ['agile', 'scrum', 'kanban'], 'skill'],
  ['Linux', ['linux', 'red hat', 'rhel', 'unix'], 'tool'],
  ['Windows Server', ['windows server'], 'tool'],
  ['Active Directory', ['active directory'], 'tool'],
  ['AWS', ['aws', 'amazon web services', 'govcloud'], 'tool'],
  ['Azure', ['azure'], 'tool'],
  ['Python', ['python'], 'tool'],
  ['Java', ['java'], 'tool'],
  ['JavaScript', ['javascript'], 'tool'],
  ['TypeScript', ['typescript'], 'tool'],
  ['C++', ['c++'], 'tool'],
  ['C#', ['c#'], 'tool'],
  ['SQL', ['sql', 'mysql', 'postgresql', 't-sql'], 'tool'],
  ['MATLAB', ['matlab', 'simulink'], 'tool'],
  ['LabVIEW', ['labview'], 'tool'],
  ['Splunk', ['splunk'], 'tool'],
  ['Cisco', ['cisco'], 'tool'],
  ['VMware', ['vmware'], 'tool'],
  // engineering and business software
  ['CATIA', ['catia'], 'tool'],
  ['SolidWorks', ['solidworks'], 'tool'],
  ['AutoCAD', ['autocad'], 'tool'],
  ['Creo', ['creo', 'pro/e', 'pro engineer'], 'tool'],
  ['Siemens NX', ['siemens nx', 'unigraphics'], 'tool'],
  ['ANSYS', ['ansys'], 'tool'],
  ['NASTRAN', ['nastran', 'femap'], 'tool'],
  ['SAP', ['sap'], 'tool'],
  ['Maximo', ['maximo'], 'tool'],
  ['Excel', ['excel', 'spreadsheets', 'spreadsheet'], 'tool'],
  ['Microsoft Office', ['microsoft office', 'ms office', 'office 365', 'microsoft 365'], 'tool'],
  ['MS Project', ['ms project', 'microsoft project'], 'tool'],
  ['Power BI', ['power bi', 'powerbi'], 'tool'],
  ['Tableau', ['tableau'], 'tool'],
  ['Jira / Confluence', ['jira', 'confluence'], 'tool'],
  // Air Force maintenance and finance systems
  ['IMDS', ['imds', 'integrated maintenance data system'], 'tool'],
  ['G081', ['g081'], 'tool'],
  ['REMIS', ['remis'], 'tool'],
  ['ALIS / ODIN', ['alis', 'odin'], 'tool'],
  ['D200', ['d200'], 'tool'],
  ['DEAMS', ['deams'], 'tool'],
  ['DTS', ['dts', 'defense travel system'], 'tool'],
].map(([label, aliases, cat]) => ({ label, cat, aliases: aliases.map((a) => ({ a, re: phraseRe(a) })) }));

const ALIAS_WORDS = new Set();
TERMS.forEach((t) => t.aliases.forEach(({ a }) => { ALIAS_WORDS.add(a); a.split(/[\s/]+/).forEach((w) => ALIAS_WORDS.add(w)); }));

const ACR_SKIP = new Set(('US USA U.S. EEO EOE AA LLC INC HR ID II III IV AM PM MST MT ET PT N/A NA FAQ USAJOBS OPM DOD DOE TBD ASAP CEO FT PTO 401K OR AND THE FOR NOTE EST PST CST UT USD QR URL WWW COVID COVID-19 M/F LGBTQ LGBTQ+ DEI ADA SSN GED USAF AFB HAFB LM NG BAH SF GS WG OK TX CA CO AZ NM NV VA MD FL AL OH ' +
  // Federal hiring paperwork (Dec 30, 2026): codes from USAJOBS announcements that aren't skills or job keywords.
  'PCS TDY CONUS OCONUS IAW JTR PPP MSP VEOA VRA VOW CTAP ICTAP RPL NAF TDP KSA KSAS ART ARTS AFPC AFPCART AFSC AFRC RIF LWOP FERS TSP FEHB FEGLI DHA MSPB NCS SES PP ADP PDF FAQS EOD JOA OPM CONT CONT\'D').split(' '));

/* ---------- posting structure ---------- */
/** Splits the posting into lines, each weighted: required 3, preferred 1.5, anything else 1. */
function postingLines(raw) {
  let mode = 'other';
  return raw.split('\n').map((text) => {
    const t = text.trim();
    const ws = t.split(/\s+/).filter(Boolean);
    const caps = ws.filter((w) => /^[A-Z0-9(&]/.test(w)).length;
    const heading = t.length > 0 && t.length <= 70 && !/^[-•*·▪●◦]/.test(t) &&
      (/:$/.test(t) || (ws.length <= 6 && !/[.]$/.test(t) && caps > ws.length / 2));
    if (heading) {
      if (/(desired|preferred|nice to have|bonus|desirable|\bplus\b)/i.test(t) && !/security\s*plus/i.test(t)) mode = 'pref';
      else if (/(basic qualification|minimum qualification|required|requirement|must have|what you'?ll need|you have|conditions of employment|specialized experience|qualifications)/i.test(t)) mode = 'req';
      else if (/(responsibilit|duties|what you'?ll do|about the (job|role)|overview|summary|description)/i.test(t)) mode = 'duty';
    }
    let w = mode === 'req' ? 3 : mode === 'pref' ? 1.5 : 1;
    if (/\b(required|must|mandatory)\b/i.test(t) && !heading) w = 3;
    else if (/\b(preferred|desired|a plus|nice to have)\b/i.test(t) && !heading) w = Math.min(w, 1.5);
    return { text, w, req: w >= 3, mode };
  });
}
/** True when the text is a pasted USAJOBS announcement (it carries several of the page's own section names). */
function isUsajobs(raw) {
  return ['This job is open to', 'How you will be evaluated', 'Required Documents', 'How to Apply', 'Announcement number', 'Control number']
    .filter((m) => raw.toLowerCase().includes(m.toLowerCase())).length >= 3;
}
/**
 * The part of a USAJOBS announcement that describes the work: its Duties and Qualifications sections, without the
 * paperwork around them (who can apply, required documents, how to apply, benefits) or the physical-demands and
 * unpaid-experience notes inside Qualifications. Keywords come only from here; knockout checks still read everything.
 */
function usajobsWork(raw) {
  const SECTION = /^(summary|this job is open to|duties|requirements|conditions of employment|qualifications|education|additional information|benefits|how you will be evaluated|required documents|how to apply|next steps|fair and transparent|overview|agency contact information)$/i;
  const SKIP_PARA = /^(conditions of employment cont|functional requirements|environmental factors|part-time or unpaid experience|volunteer work experience)/i;
  let keep = false, skipPara = false;
  const out = [];
  raw.split('\n').forEach((line) => {
    const t = line.trim();
    const sec = t.match(SECTION);
    if (sec) { keep = /^(duties|qualifications)$/i.test(t); skipPara = false; out.push(keep ? line : ''); return; }
    if (!keep) return;
    if (SKIP_PARA.test(t)) skipPara = true;
    else if (/^[A-Z][A-Z /&'-]{3,}:/.test(t) || !t) skipPara = skipPara && !!t;
    if (!skipPara && !/^help$/i.test(t)) out.push(line);
  });
  const text = out.join('\n').trim();
  return text.length >= 200 ? text : raw;
}
function stripBoilerplate(raw) {
  // Job sites put other jobs and "insights" under the posting; a full-page copy brings them along. Cut there.
  const cut = raw.search(/\n\s*(similar jobs|related jobs|recommended jobs|jobs you may (?:also )?like|insights from previous hires|people also viewed|share this job)\s*\n/i);
  if (cut > 200) raw = raw.slice(0, cut);
  // Recruiter tracking tags such as "#MPR" or "#LI-Onsite" aren't requirements.
  raw = raw.replace(/(^|\s)#[A-Za-z][\w-]*/g, '$1');
  return raw.replace(/[^.\n]*(equal opportunity|without regard to|reasonable accommodation|affirmative action|e-verify|pay transparency|protected veteran|drug[- ]free workplace)[^.\n]*\.?/gi, ' ');
}

/* ---------- keyword analysis ---------- */
function analyzeKeywords(lines, resume, resWords) {
  const found = new Map();
  lines.forEach((L) => {
    if (!L.text.trim()) return;
    TERMS.forEach((t, i) => {
      t.aliases.forEach(({ a, re }) => {
        const m = L.text.match(re);
        if (!m) return;
        let f = found.get(i);
        if (!f) { f = { kind: 'dict', term: t, label: t.label, cat: t.cat, postAliases: new Set(), weight: 0, count: 0, display: m[0].replace(/\s+/g, ' ') }; found.set(i, f); }
        f.postAliases.add(a); f.weight = Math.max(f.weight, L.w); f.count++;
      });
    });
  });

  // Drop a term whose posting wording only appears inside a longer matched term ("NDI" inside "NDI Level II").
  const list = [...found.values()];
  list.forEach((f) => {
    const inside = list.some((o) => o !== f && o.count >= f.count &&
      [...f.postAliases].every((a) => [...o.postAliases].some((b) => b !== a && b.includes(a))));
    if (inside) f.drop = true;
  });

  const items = [];
  found.forEach((f) => {
    if (f.drop) return;
    const resHits = f.term.aliases.filter((x) => x.re.test(resume));
    const post = [...f.postAliases];
    const exact = resHits.some((x) => post.some((p) => p === x.a || p.includes(x.a) || x.a.includes(p)));
    const status = exact ? 'hit' : resHits.length ? 'near' : 'miss';
    let resDisplay = null;
    if (status === 'near') { const m = resume.match(resHits[0].re); resDisplay = m ? m[0] : resHits[0].a; }
    items.push({ ...f, status, resDisplay });
  });

  // Acronyms and codes the dictionary doesn't know. An all-caps word the posting also writes in lowercase ("MUST",
  // "NOT", "DUTIES") is emphasis, not an acronym; form numbers (SF-50, DD-214, X-118C) aren't keywords either.
  const lowerWords = new Set(lines.flatMap((L) => (L.text.match(/\b[a-z][a-z'-]+\b/g) || [])));
  const acr = new Map();
  lines.forEach((L) => {
    const raw = L.text;
    const shout = (raw.match(/\b[A-Z]{5,}\b/g) || []).length >= 2;
    if (shout) return;
    raw.split(/[\s,;:()"'[\]]+/).forEach((tok) => {
      tok = tok.replace(/^[^A-Za-z0-9]+/, '').replace(/[^A-Za-z0-9+#]+$/, '');
      if (tok.length < 2 || tok.length > 16) return;
      const caps = (tok.match(/[A-Z]/g) || []).length, lets = (tok.match(/[A-Za-z]/g) || []).length;
      if (caps < 2 || caps / lets < 0.6) return;
      if (/^[A-Z]+$/.test(tok) && (tok.length >= 7 || tok.length <= 2)) return;
      if (/^\d/.test(tok)) return;
      if (/^(GS|WG|WL|WS|NH)-?\d/i.test(tok)) return;
      if (/^(SF|DD|OF|AF|X)-?\d/i.test(tok)) return;
      if (/^[A-Z]+$/.test(tok) && (lowerWords.has(tok.toLowerCase()) || STOP.has(tok.toLowerCase()))) return;
      const up = tok.toUpperCase(), low = tok.toLowerCase();
      if (ACR_SKIP.has(up) || ACR_SKIP.has(up.replace(/\./g, '')) || ALIAS_WORDS.has(low)) return;
      let a = acr.get(up);
      if (!a) { a = { kind: 'acr', label: tok, display: tok, weight: 0, count: 0 }; acr.set(up, a); }
      a.weight = Math.max(a.weight, L.w); a.count++;
    });
  });
  acr.forEach((a) => {
    const re = phraseRe(a.label.toLowerCase());
    let status = re.test(resume) ? 'hit' : 'miss';
    let resDisplay = null;
    if (status === 'miss' && /[-/.]/.test(a.label) && a.label.length >= 4) {
      const c = a.label.toLowerCase().replace(/[-/.\s]/g, '');
      const m = resume.match(new RegExp('(?<![a-z0-9])' + c.split('').map(reEsc).join('[-/.\\s]?') + '(?![a-z0-9])', 'i'));
      if (m) { status = 'near'; resDisplay = m[0]; }
    }
    items.push({ ...a, status, resDisplay });
  });

  // Words and two-word phrases the posting repeats.
  const covered = items.map((i) => (i.display || i.label).toLowerCase());
  const foundWords = new Set();
  found.forEach((f) => f.postAliases.forEach((a) => { covered.push(a); a.split(/[\s/-]+/).forEach((w) => foundWords.add(w)); }));
  const uni = new Map(), bi = new Map();
  const bump = (map, key, surface, w) => {
    let e = map.get(key);
    if (!e) { e = { key, surface, count: 0, weight: 0 }; map.set(key, e); }
    e.count++; e.weight = Math.max(e.weight, w);
  };
  // Phrases come from the duties and qualifications, not the header or company blurb, when the posting has those sections.
  const sectioned = lines.some((L) => L.mode !== 'other');
  lines.forEach((L) => {
    if (sectioned && L.mode === 'other') return;
    // Two-word phrases never span a comma, slash or bracket ("aerospace, automotive" isn't a phrase).
    L.text.split(/[,;:()[\]/|]+|\s[-–]\s/).forEach((chunk) => {
      const ws = words(chunk);
      for (let i = 0; i < ws.length; i++) {
        const a = ws[i];
        const okA = !STOP.has(a) && a.length >= 3 && !/\d/.test(a);
        if (okA && a.length >= 4) bump(uni, stem(a), a, L.w);
        const b = ws[i + 1];
        if (okA && b && !STOP.has(b) && b.length >= 3 && !/\d/.test(b)) bump(bi, stem(a) + ' ' + stem(b), a + ' ' + b, L.w);
      }
    });
  });
  const overlaps = (s) => covered.some((c) => c.includes(s) || s.includes(c)) || ALIAS_WORDS.has(s) || s.split(' ').some((w) => foundWords.has(w));
  const cands = [];
  bi.forEach((e) => { if (e.count >= 2 && !overlaps(e.surface)) cands.push({ ...e, n: 2, score: e.count * e.weight * 1.5 }); });
  uni.forEach((e) => { if ((e.count >= 3 || (e.count >= 2 && e.weight >= 3)) && !overlaps(e.surface)) cands.push({ ...e, n: 1, score: e.count * e.weight }); });
  cands.sort((x, y) => y.score - x.score);
  const chosen = [];
  for (const c of cands) {
    if (chosen.length >= 12) break;
    if (c.n === 1 && chosen.some((o) => o.n === 2 && o.key.split(' ').includes(c.key))) continue;
    if (c.n === 2) {
      const idx = chosen.findIndex((o) => o.n === 1 && c.key.split(' ').includes(o.key));
      if (idx >= 0) chosen.splice(idx, 1);
    }
    chosen.push(c);
  }
  chosen.forEach((c) => {
    let status;
    if (c.n === 1) status = resWords.uni.has(c.key) ? 'hit' : 'miss';
    else {
      const [x, y] = c.key.split(' ');
      status = resWords.bi.has(c.key) ? 'hit' : (resWords.uni.has(x) && resWords.uni.has(y)) ? 'near' : 'miss';
    }
    items.push({ kind: 'phrase', label: c.surface, display: c.surface, weight: c.weight * 0.6, count: c.count, status, resDisplay: null });
  });
  return items;
}

function resumeWordSets(text) {
  const ws = words(text).map(stem);
  const uni = new Set(ws), bi = new Set();
  for (let i = 0; i < ws.length - 1; i++) bi.add(ws[i] + ' ' + ws[i + 1]);
  return { uni, bi };
}

/* ---------- dates and experience ---------- */
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MPAT = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DPAT = '(?:' + MPAT + '\\s*,?\\s*(?:19|20)\\d{2}|\\d{1,2}\\s*\\/\\s*(?:19|20)\\d{2}|(?:19|20)\\d{2})';
const RANGE_SRC = '(' + DPAT + ')\\s*(?:-|to|thru|through|until)\\s*(' + DPAT + '|present|current|now|today|ongoing)';
function parseD(s, now) {
  s = s.toLowerCase().trim();
  if (/present|current|now|today|ongoing/.test(s)) return { m: now.getFullYear() * 12 + now.getMonth(), hasMonth: true, present: true };
  const y = +s.match(/(19|20)\d{2}/)[0];
  let mm = null;
  const mn = s.match(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/);
  if (mn) mm = MON[mn[1]];
  else { const n = s.match(/^(\d{1,2})\s*\//); if (n && +n[1] >= 1 && +n[1] <= 12) mm = +n[1] - 1; }
  return { m: y * 12 + (mm == null ? 6 : mm), hasMonth: mm != null, present: false };
}
/** Date ranges outside the Education section, and the years they cover (overlaps counted once). */
function resumeDates(raw, now) {
  let section = 'other';
  const ranges = [];
  raw.split('\n').forEach((line) => {
    const t = line.trim();
    if (t.length && t.length <= 45 && !/[.]$/.test(t)) {
      if (/^(education|academic|training|certifications?|licenses?|professional development|courses?|coursework|degrees?)\b/i.test(t)) section = 'edu';
      else if (/^(experience|work experience|professional experience|employment|work history|career history|military experience|relevant experience|federal experience)\b/i.test(t)) section = 'exp';
      else if (/^(skills|technical skills|summary|profile|objective|core competencies|references|awards|volunteer|clearance)\b/i.test(t)) section = 'other';
    }
    const re = new RegExp(RANGE_SRC, 'gi');
    let m;
    while ((m = re.exec(line))) {
      const a = parseD(m[1], now), b = parseD(m[2], now);
      if (b.m < a.m || b.m - a.m > 50 * 12) continue;
      ranges.push({ start: a.m, end: b.m + (b.hasMonth && !b.present ? 1 : 0), months: a.hasMonth && b.hasMonth, section, line: t });
    }
  });
  const work = ranges.filter((r) => r.section !== 'edu');
  const sorted = work.map((r) => [r.start, r.end]).sort((x, y) => x[0] - y[0]);
  let total = 0, cur = null;
  sorted.forEach(([s, e]) => {
    if (!cur) cur = [s, e];
    else if (s <= cur[1]) cur[1] = Math.max(cur[1], e);
    else { total += cur[1] - cur[0]; cur = [s, e]; }
  });
  if (cur) total += cur[1] - cur[0];
  return { work, years: total / 12 };
}
function postingYears(lines) {
  let best = 0, bestReq = 0;
  lines.forEach((L) => {
    let t = L.text.toLowerCase();
    const found = [];
    t = t.replace(/(\d{1,2})\s*(?:-|to)\s*\d{1,2}\s*(?:years?|yrs?)/g, (_, a) => { found.push(+a); return ' '; });
    const re = /(\d{1,2})\s*(?:\+|plus)?\s*(?:or more\s+)?(?:years?|yrs?)\b/g;
    let m; while ((m = re.exec(t))) found.push(+m[1]);
    const ns = found.filter((n) => n > 0 && n <= 30);
    if (!ns.length) return;
    // "5 years with a degree, or 9 years in lieu of degree": the lower bar is what screens people out.
    const n = /in lieu|\bor\b|substitut/.test(t) ? Math.min(...ns) : Math.max(...ns);
    best = Math.max(best, n); if (L.req) bestReq = Math.max(bestReq, n);
  });
  return bestReq || best;
}

/* ---------- degrees ---------- */
const DEG = [
  { lvl: 5, name: 'doctorate', re: /ph\.?\s?d|doctorate|doctoral/i },
  { lvl: 4, name: "master's degree", re: /master'?s|\bm\.?s\.?(?=\s*(?:degree|in\b|,))|\bmba\b|\bm\.?a\.?(?=\s*(?:degree|in\b))/i },
  { lvl: 3, name: "bachelor's degree", re: /bachelor|\bb\.?s\.?(?=\s*(?:degree|in\b|,|-))|\bb\.?a\.?(?=\s*(?:degree|in\b|,))|\bbs\/ba\b|four[- ]year degree|4[- ]year degree/i },
  { lvl: 2, name: 'associate degree', re: /associate'?s?\s+(?:degree|of|in)|\ba\.?a\.?s\b\.?|\ba\.a\.(?=\s*(?:degree|in\b|,))|two[- ]year degree|2[- ]year degree/i },
  { lvl: 1, name: 'high school diploma / GED', re: /high school|\bged\b|hs diploma/i },
];
function degreeLevel(text, highest) {
  const hits = DEG.filter((d) => d.re.test(text));
  if (!hits.length) return null;
  return highest ? hits[0] : hits[hits.length - 1];
}

/* ---------- checks ---------- */
const mk = (status) => (title, detail) => ({ status, title, detail });
const ok = mk('ok'), warn = mk('warn'), bad = mk('bad'), info = mk('info');

function knockoutChecks(post, res, lines, mode, kw, exp) {
  // "U.S." becomes "us" so its periods don't end a sentence for the patterns below.
  const P = post.toLowerCase().replace(/\bu\.s\.(?=\s|$)/g, 'us'), R = res.toLowerCase().replace(/\bu\.s\.(?=\s|$)/g, 'us'), out = [];

  // clearance
  if (/\b(clearance|secret|ts\/sci|public trust)\b/.test(P)) {
    let level = /ts\/sci|top secret\s*\/\s*sci/.test(P) ? 'TS/SCI' : /top secret/.test(P) ? 'Top Secret' : /\bsecret\b/.test(P) ? 'Secret' : /public trust/.test(P) ? 'Public Trust' : '';
    const m = P.match(/(active|current|existing|must (?:have|possess|hold)|requires? (?:an? )?|possess (?:an? )?)[^.\n]{0,60}?(top secret|ts\/sci|\bsecret\b|clearance)/);
    const active = !!(m && !/obtain|eligib/.test(m[0]));
    if (active && m[2] !== 'clearance') level = { 'top secret': 'Top Secret', 'ts/sci': 'TS/SCI', secret: 'Secret' }[m[2]];
    const lvlTxt = level ? level + ' ' : '';
    const obtain = /(ability to obtain|able to obtain|eligib\w* (?:to obtain|for)|obtain and maintain|obtain an?\b|be able to get)[^.\n]{0,80}(secret|clearance|public trust)/.test(P);
    const resHas = /(ts\/sci|top secret|\bsecret\b|public trust|clearance)/.test(R);
    const resActive = /(active|current)[^.\n]{0,40}(ts\/sci|top secret|\bsecret\b|clearance)|(ts\/sci|top secret|\bsecret\b|clearance)[^.\n]{0,25}(active|current)/.test(R);
    if (active) {
      if (resHas && resActive) out.push(ok(`Active ${lvlTxt}clearance required`, 'Your resume lists a clearance and says it is active. Keep it near the top.'));
      else if (resHas) out.push(warn(`Active ${lvlTxt}clearance required`, `Your resume mentions a clearance but doesn't clearly say it's active. Spell it out near the top, e.g. "Active DoD ${level || 'Secret'} clearance."`));
      else out.push(bad(`Active ${lvlTxt}clearance required`, `Your resume doesn't mention a clearance. If you hold one, add it near the top (e.g. "Active DoD ${level || 'Secret'} clearance"). If you don't, this is likely a knockout for this posting.`));
    } else if (obtain) {
      out.push(resHas ? ok(`Must be able to get a ${lvlTxt}clearance`, 'Your resume mentions a clearance.')
        : warn(`Must be able to get a ${lvlTxt}clearance`, `If it's true, add a line like "U.S. citizen, eligible for a ${level || 'security'} clearance."`));
    } else {
      out.push(info(`${level || 'Security'} clearance mentioned`, resHas ? 'Your resume mentions a clearance.' : 'If you hold or have held a clearance, list the level and status.'));
    }
  }

  // citizenship
  if (/\b(u\.?\s?s\.?|united states)\s+citizen/.test(P) || /\bus person\b/.test(P)) {
    out.push(/citizen/.test(R) ? ok('U.S. citizenship required', 'Your resume says you are a U.S. citizen.')
      : warn('U.S. citizenship required', 'You\'ll answer this in the application. Adding "U.S. Citizen" to your contact line removes any doubt for the recruiter.'));
  }

  // years of experience
  const need = postingYears(lines);
  if (need) {
    if (!exp.work.length) out.push(warn(`Posting asks for ${need}+ years`, 'No date ranges found in your resume, so screening software can\'t count your experience. Use a format like "Jan 2020 - Present" on every job.'));
    else if (exp.years + 0.25 >= need) out.push(ok(`Posting asks for ${need}+ years`, `Your dated work history adds up to about ${exp.years.toFixed(1)} years.`));
    else out.push(warn(`Posting asks for ${need}+ years`, `Your dated work history adds up to about ${exp.years.toFixed(1)} years. Make sure every relevant job, including military service, is listed with dates.`));
  }

  // degree
  const reqLines = lines.filter((l) => l.req).map((l) => l.text).join('\n');
  const pDeg = degreeLevel(reqLines, false) || degreeLevel(post, false);
  if (pDeg) {
    const equiv = /(or equivalent|equivalent (?:combination|experience)|in lieu of|substitut)/i.test(post);
    const rDeg = degreeLevel(res, true);
    const an = (s) => (/^[aeiou]/i.test(s) ? 'an ' : 'a ') + s;
    if (rDeg && rDeg.lvl >= pDeg.lvl) out.push(ok(`Education: ${pDeg.name}`, `Your resume shows ${an(rDeg.name)}.`));
    else if (equiv) out.push(warn(`Education: ${pDeg.name} (or equivalent)`, `The posting allows equivalent experience. Make your years and level of experience easy to find.${rDeg ? '' : ' If you have a degree or diploma, list it under an "Education" heading.'}`));
    else out.push(bad(`Education: ${pDeg.name}`, rDeg ? `Your resume shows ${an(rDeg.name)}. This may screen you out unless you have more education to list.` : 'No degree found in your resume. If you have one, list it under an "Education" heading with the degree name spelled out.'));
  }

  // required certifications
  kw.filter((k) => k.kind === 'dict' && k.cat === 'cert' && k.weight >= 3).forEach((k) => {
    if (k.status === 'hit') out.push(ok(`Required: ${k.display}`, 'Found on your resume.'));
    else if (k.status === 'near') out.push(warn(`Required: ${k.display}`, `Your resume says "${k.resDisplay}". Use the posting's wording ("${k.display}") so the software matches it.`));
    else out.push(bad(`Required: ${k.display}`, 'Not found on your resume. If you have it, list it under a "Certifications" heading using this exact name.'));
  });

  if (mode === 'contractor') {
    out.push(info('Finish the screening questions', 'Most contractor portals ask extra questions after you upload a resume (citizenship, clearance, relocation). Complete them in the same session or your application may stay incomplete.'));
  } else if (/questionnaire|assessment/i.test(post)) {
    out.push(info('Questionnaire answers must match your resume', 'HR checks every "expert" or "I have done this" answer against your resume. If a line doesn\'t back it up, your rating can be lowered.'));
  }
  if (!out.some((c) => c.status !== 'info')) out.unshift(ok('No obvious knockouts found', 'The posting doesn\'t mention a clearance, citizenship, degree, or year requirement we could detect. Read the qualifications yourself to be sure.'));
  return out;
}

function formatChecks(res, mode, exp, pdfOdd = false) {
  const R = res.toLowerCase(), out = [];
  const wc = words(res).length;

  if (/\b\d{3}-\d{2}-\d{4}\b/.test(res)) out.push(bad('Remove your Social Security number', 'Never put an SSN on a resume.'));
  if (/(date of birth|\bdob\b|birth date)/.test(R)) out.push(bad('Remove your date of birth', 'Employers don\'t need it and it can invite age bias.'));

  if (/�|â€|Ã[\u0080-¿]/.test(res)) out.push(bad('Some characters came through garbled', 'Screening software may misread your resume the same way. Save it as a simple .docx or text-based PDF without special symbols.'));
  else if (pdfOdd) out.push(warn('Some letters came through as special characters', 'Your paste has PDF leftovers, such as "ﬁ" or "ﬂ" joined into one character or bullet symbols the computer can\'t read. Screening software may misread those words. Save your resume as a .docx, or as a PDF from Word, and paste again to check.'));
  const tabs = (res.match(/\t/g) || []).length;
  const gaps = res.split('\n').filter((l) => /\S {4,}\S/.test(l)).length;
  if (tabs >= 5 || gaps >= 5) out.push(warn('Looks like columns or tables', 'Two-column layouts and tables are often read out of order. A single-column layout is safest.'));

  const email = /[\w.+-]+@[\w-]+\.[\w.]+/.test(res), phone = /(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/.test(res);
  if (email && phone) out.push(ok('Contact info found', 'Email and phone number are both readable.'));
  else out.push(warn('Contact info', `Couldn't find ${!email && !phone ? 'an email or phone number' : !email ? 'an email address' : 'a phone number'}. Put it as plain text at the top, not in a header or footer.`));

  const heads = {
    Experience: /^\s*(work |professional |relevant |military |federal )?(experience|employment|work history|career history)\s*:?\s*$/im,
    Education: /^\s*(education|education and training|academic)\b.*$/im,
    Skills: /^\s*(skills|technical skills|core competencies|key skills|certifications)\b.*$/im,
  };
  const missingHeads = Object.keys(heads).filter((k) => !heads[k].test(res));
  if (!missingHeads.length) out.push(ok('Standard section headings', 'Experience, Education, and Skills headings are easy for software to find.'));
  else out.push(warn('Section headings', `Couldn't find a clear ${missingHeads.join(', ')} heading. Plain headings like "Experience" and "Education" help software sort your resume.`));

  if (!exp.work.length) out.push(warn('No job dates found', 'Add start and end dates to each job, like "Jan 2020 - Present". Software uses them to count your years of experience.'));

  if (mode === 'federal') {
    if (wc > 1150) out.push(bad('Probably over two pages', `About ${wc} words. USAJOBS won't accept a resume longer than two pages. Check the page count in your file and cut older or unrelated detail.`));
    else if (wc > 950) out.push(warn('Close to the two-page limit', `About ${wc} words. Check the page count in your file. USAJOBS won't accept more than two pages.`));
    else out.push(ok('Length', `About ${wc} words, which should fit within the two-page limit.`));

    if (exp.work.length) {
      const noMonth = exp.work.filter((r) => !r.months).length;
      if (noMonth) out.push(warn('Use month and year for every job', `${noMonth} of ${exp.work.length} date range${exp.work.length > 1 ? 's' : ''} only show${noMonth === 1 ? 's' : ''} the year. Federal HR uses month/year to count your experience, e.g. "04/2021 - Present".`));
      else out.push(ok('Month and year dates', 'Every date range includes the month.'));
    }
    const hrs = (res.match(/\b\d{1,2}\s*\+?\s*(?:hours|hrs)\.?\s*(?:per|\/|a|each)\s*(?:week|wk)\b/gi) || []).length +
      (res.match(/(?:hours|hrs)\s*(?:per|\/)\s*(?:week|wk)\.?\s*:?\s*\d{1,2}\b/gi) || []).length;
    const jobs = Math.max(exp.work.length, 1);
    if (hrs >= jobs) out.push(ok('Hours per week', 'Each job lists hours per week.'));
    else out.push(warn('Add hours per week to each job', `Found hours per week on ${hrs} of about ${jobs} job${jobs > 1 ? 's' : ''}. Federal HR needs this to credit part-time and full-time work (e.g. "40 hours per week").`));

    if (/\b(photo|headshot)\b/.test(R)) out.push(warn('No photos', 'Federal resumes should not include photos or graphics.'));
  } else {
    if (wc < 200) out.push(warn('Resume looks short', `About ${wc} words. Add specific results, tools, and aircraft or programs you've worked on.`));
    else if (wc > 1200) out.push(info('Long resume', `About ${wc} words. Screening software doesn't mind, but recruiters skim. One to two pages is typical for contractor jobs.`));
    else out.push(ok('Length', `About ${wc} words. A good length for a contractor resume.`));
  }
  return out;
}

/** The posting's "specialized experience" paragraph (federal announcements), or null. */
function specializedExperience(post) {
  const i = post.search(/specialized experience/i);
  if (i < 0) return jobElements(post);
  let start = post.lastIndexOf('\n', i); start = start < 0 ? 0 : start + 1;
  const rest = post.slice(start);
  const end = rest.search(/\n\s*\n/);
  let para = end < 0 ? rest : rest.slice(0, end);
  if (para.length < 140 && end >= 0) {
    const more = rest.slice(end).replace(/^\s+/, '');
    const e2 = more.search(/\n\s*\n/);
    para += '\n' + (e2 < 0 ? more : more.slice(0, e2));
  }
  return para.trim().slice(0, 1400);
}
/**
 * Trade (WG) announcements have no "specialized experience" paragraph: they list "job elements" (and a "screen out"
 * element) instead. Returns that list, marked so the page names it correctly, or null.
 */
function jobElements(post) {
  const i = post.search(/job elements?\s*:/i);
  if (i < 0) return null;
  let start = post.lastIndexOf('\n', i); start = start < 0 ? 0 : start + 1;
  const lines = post.slice(start).split('\n');
  // Skip the list's own intro ("Your qualifications will be evaluated on the basis of…") so only the elements are scored.
  const out = [];
  for (const l of lines.slice(1)) {
    const t = l.trim();
    if (!t) { if (out.length) break; continue; }
    if (/^[A-Z][A-Z /&'-]{3,}:/.test(t) && !/^job elements/i.test(t)) break;
    out.push(l);
  }
  const para = out.join('\n').trim().slice(0, 1600);
  return para.length > 80 ? Object.assign(new String(para), { elements: true }) : null;
}
// Everyday words in qualification prose that no one should add to a resume (Dec 30, 2026).
const SPEC_SKIP = new Set('make-up limited wide similar determine determining whether properly portions portion extent reading understanding operating operation settings interrelated self-contained level levels quality type types relates related relating various variety knowledge skill skills ability abilities make makes used using perform performing performs well proper appropriate'.split(' '));
/** Splits the paragraph into tokens; each content word is marked y (on the resume) or n (missing). */
function specTokens(para, resWords) {
  const seen = new Map();
  let hits = 0, total = 0;
  const tokens = (para.match(/[A-Za-z][A-Za-z'-]*|[^A-Za-z]+/g) || []).map((tok) => {
    if (!/^[A-Za-z]/.test(tok)) return { t: tok };
    const low = tok.toLowerCase();
    if (STOP.has(low) || SPEC_SKIP.has(low) || low.length < 4) return { t: tok };
    const s = stem(low), y = resWords.uni.has(s);
    if (!seen.has(s)) { seen.set(s, { w: low, y }); total++; if (y) hits++; }
    return { t: tok, y };
  });
  return { tokens, hits, total, missing: [...seen.values()].filter((v) => !v.y).map((v) => v.w) };
}

/**
 * The whole check. Returns plain data: { error } when a box is too short, otherwise the score,
 * keyword lists (most important first), knockout and format checks, and the federal paragraph.
 */
function analyze(postingText, resumeText, mode, now) {
  mode = mode === 'federal' ? 'federal' : 'contractor';
  now = now || new Date();
  const postRaw = clean(postingText), resRaw = clean(resumeText);
  if (postRaw.trim().length < 80) return { error: 'Paste the full job posting first.' };
  if (resRaw.trim().length < 80) return { error: 'Paste your resume text too.' };

  const post = stripBoilerplate(postRaw);
  const lines = postingLines(isUsajobs(post) ? usajobsWork(post) : post);
  const resWords = resumeWordSets(resRaw);
  const kw = analyzeKeywords(lines, resRaw, resWords);
  const exp = resumeDates(resRaw, now);
  const knockouts = knockoutChecks(post, resRaw, lines, mode, kw, exp);
  const format = formatChecks(resRaw, mode, exp, PDF_ODD.test(resumeText || ''));

  const byPri = (a, b) => (b.weight - a.weight) || (b.count - a.count);
  const pick = (s) => kw.filter((k) => k.status === s).sort(byPri).map((k) => ({ display: k.display, required: k.weight >= 3, kind: k.kind, resDisplay: k.resDisplay }));
  const tot = kw.reduce((s, k) => s + k.weight, 0);
  const got = kw.reduce((s, k) => s + (k.status === 'hit' ? k.weight : k.status === 'near' ? k.weight / 2 : 0), 0);
  const score = tot ? Math.round(got / tot * 100) : 0;
  const band = score >= 75 ? 'ok' : score >= 50 ? 'warn' : 'bad';

  let specialized = null;
  if (mode === 'federal') {
    const para = specializedExperience(post);
    specialized = para ? Object.assign(specTokens(String(para), resWords), { elements: !!para.elements }) : { missingParagraph: true };
  }
  return {
    mode, score, band, total: kw.length,
    missing: pick('miss'), near: pick('near'), found: pick('hit'),
    knockouts, format, specialized,
    years: exp.years, jobs: exp.work.length,
  };
}

/* ---------- page ---------- */
const VERDICT = { ok: 'Strong Match', warn: 'Fair Match: Worth Tightening', bad: 'Weak Match: Likely Filtered Out' };
const ICON = { ok: '✓', warn: '!', bad: '✕', info: 'i' };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

// Check titles in Title Case, the site's rule: a, an, and, but, or, nor, to, of, vs stay lowercase
// unless first or last; numbers, acronyms and mixed-case words stay as written.
const SMALL = new Set(['a', 'an', 'and', 'but', 'or', 'nor', 'to', 'of', 'vs']);
const titleCase = (t) => {
  const ws = String(t).split(' ');
  return ws.map((w, i) => {
    const core = w.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    const first = w.search(/[a-z]/i);
    if (first < 0 || /^\W*\d/.test(w) || (/[A-Z]/.test(w.slice(first + 1)) && /[a-z]/.test(w.slice(first + 1)))) return w;
    if (i > 0 && i < ws.length - 1 && SMALL.has(core) && !/[A-Z]{2}/.test(w)) return w.toLowerCase();
    return w.slice(0, first) + w.charAt(first).toUpperCase() + w.slice(first + 1);
  }).join(' ');
};

function checkItem(c) {
  return `<li class="rc-check rc-${c.status}"><span class="rc-icon" aria-hidden="true">${ICON[c.status]}</span><div><strong>${h(titleCase(c.title))}</strong><p>${h(c.detail)}</p></div></li>`;
}

/** Results as HTML. No style attributes or inline handlers: the site's CSP blocks both. */
function renderResults(r) {
  let html = '';
  const knockBad = r.knockouts.filter((c) => c.status === 'bad').length;
  if (r.total < 3) {
    html += `<div class="rc-box"><h2>Not Enough to Compare</h2><p>We could only find ${plural(r.total, 'key term')} in this posting. Make sure you pasted the whole thing, including the qualifications.</p></div>`;
  } else {
    const dash = Math.max(0, Math.min(100, r.score));
    html += `<div class="rc-box rc-score">
<svg class="rc-ring rc-${r.band}" viewBox="0 0 36 36" width="108" height="108" role="img" aria-label="Keyword match ${r.score} percent"><circle class="rc-ring-track" cx="18" cy="18" r="15.9155" fill="none" stroke-width="3.2"/><circle class="rc-ring-bar" cx="18" cy="18" r="15.9155" fill="none" stroke-width="3.2" stroke-linecap="round" pathLength="100" stroke-dasharray="${dash} 100" transform="rotate(-90 18 18)"/><text x="18" y="18" text-anchor="middle" dominant-baseline="central">${r.score}%</text></svg>
<div><h2>${VERDICT[r.band]}</h2><p>Your resume has <strong>${r.found.length}</strong> of <strong>${r.total}</strong> key terms from this posting${r.near.length ? `, plus <strong>${r.near.length}</strong> close match${r.near.length > 1 ? 'es' : ''} worded differently` : ''}. Terms from the required qualifications count the most.${knockBad ? ` <strong>${plural(knockBad, 'possible knockout')}</strong> below.` : ''}</p></div>
</div>`;
  }

  html += `<div class="rc-box"><h2>Possible Knockouts</h2><p class="rc-hint">These are the yes/no filters that remove applicants before anyone ranks them.</p><ul class="rc-checks">${r.knockouts.map(checkItem).join('')}</ul></div>`;

  if (r.mode === 'federal') {
    const sp = r.specialized;
    if (sp && !sp.missingParagraph) {
      const pct = sp.total ? Math.round(sp.hits / sp.total * 100) : 0;
      const body = sp.tokens.map((x) => (x.y === undefined ? h(x.t) : `<mark class="rc-${x.y ? 'y' : 'n'}">${h(x.t)}</mark>`)).join('');
      html += `<div class="rc-box"><h2>${sp.elements ? 'Job Elements' : 'Specialized Experience'}: ${pct}% Covered</h2>
<p class="rc-hint">${sp.elements ? 'Trade (WG) jobs list job elements instead of a specialized experience paragraph. HR rates your resume against them.' : 'Federal HR compares your resume to this paragraph.'} Words marked "missing" don't appear anywhere in your resume. Where it's true for you, describe that work using the same words.</p>
<div class="rc-spec">${body}</div>
<p class="rc-legend"><mark class="rc-y">on your resume</mark> <mark class="rc-n">missing</mark></p></div>`;
    } else {
      html += '<div class="rc-box"><h2>Specialized Experience</h2><p class="rc-hint">We couldn\'t find a "specialized experience" paragraph or a list of job elements in this posting. On USAJOBS they\'re under "Qualifications." Paste the full announcement to check it.</p></div>';
    }
  }

  if (r.total) {
    const chip = (k, cls) => `<li class="rc-chip rc-${cls}">${h(k.display)}${cls === 'miss' && k.required ? ' <span class="rc-tag">Required</span>' : ''}</li>`;
    html += `<div class="rc-box"><h2>Keywords</h2>
<div class="rc-row"><h3>Missing (${r.missing.length})</h3>${r.missing.length ? '<button type="button" class="rc-btn rc-small" id="rc-copy">Copy List</button>' : ''}</div>
<p class="rc-hint">Most important first. Only add what you can honestly back up, and use the posting's exact wording.</p>
${r.missing.length ? `<ul class="rc-chips">${r.missing.map((k) => chip(k, 'miss')).join('')}</ul>` : '<p class="rc-empty">Nothing missing. Nice work.</p>'}
<h3>Use The Posting's Wording (${r.near.length})</h3>
${r.near.length ? `<ul class="rc-near">${r.near.map((k) => (k.kind === 'phrase'
    ? `<li>Posting says <strong>“${h(k.display)}”</strong>. Your resume has both words, but not together.</li>`
    : `<li>Posting says <strong>“${h(k.display)}”</strong>. Your resume says <strong>“${h(k.resDisplay)}”</strong>.</li>`)).join('')}</ul>` : '<p class="rc-empty">No wording mismatches found.</p>'}
<h3>Found (${r.found.length})</h3>
${r.found.length ? `<ul class="rc-chips">${r.found.map((k) => chip(k, 'hit')).join('')}</ul>` : '<p class="rc-empty">None yet.</p>'}
</div>`;
  }

  html += `<div class="rc-box"><h2>Format Checks</h2><p class="rc-hint">Problems that can make screening software misread your resume.</p><ul class="rc-checks">${r.format.map(checkItem).join('')}</ul></div>`;
  html += `<p class="rc-honesty"><strong>Be accurate.</strong> Match the posting's words to work you've really done. Recruiters, hiring managers, and background checks verify what's on your resume${r.mode === 'federal' ? ', and federal HR checks it against your questionnaire answers' : ''}.</p>`;
  html += '<div class="rc-actions"><button type="button" class="rc-btn" id="rc-again">Check Another Posting</button></div>';
  return html;
}

/* ---------- examples (made up; shown with "Load an example") ---------- */
const EXAMPLES = {
  contractor: {
    posting: `Aircraft Structural Technician - Low Observable (EXAMPLE POSTING)
Example Aerospace Co. - Hill AFB, UT

What You'll Do:
- Perform low observable (LO) coatings removal and restoration on F-35A aircraft
- Mix and apply sealants, primers, and topcoats per technical orders and engineering drawings
- Perform composite repair and minor structural repair
- Follow FOD prevention, hazmat, and PPE requirements
- Document work in ALIS / ODIN

Basic Qualifications:
- Active DoD Secret clearance
- U.S. citizenship required
- 3+ years of aircraft maintenance experience
- High school diploma or GED
- Experience reading blueprints and technical orders

Desired Skills:
- FAA A&P license
- NDI Level II
- Experience with SAP or Maximo
- Prior USAF aircraft maintenance experience

Example Aerospace is an equal opportunity employer. All qualified applicants will receive consideration without regard to race, color, religion, sex, national origin, disability, or veteran status.`,
    resume: `JORDAN EXAMPLE
Clearfield, UT | (801) 555-0142 | jordan.example@email.com
U.S. Citizen | Secret clearance (active)

SUMMARY
Aircraft corrosion control and composites technician with 8 years of USAF and contractor experience.

EXPERIENCE
Corrosion Control Technician, Example Defense Services - Hill AFB, UT
Jun 2022 - Present
- Strip, prime, and paint F-16 components in a depot environment
- Repair composite panels and apply sealants per T.O. guidance
- Maintain hazmat logs and PPE compliance

Aircraft Structural Maintenance, U.S. Air Force - Hill AFB, UT
Mar 2018 - May 2022
- Performed sheet metal and corrosion repairs on F-16 aircraft
- Read schematics and engineering data to fabricate repair parts
- FOD walk lead for flightline section

EDUCATION
Community College of the Air Force - A.A.S. Aircraft Structural Maintenance, 2021

SKILLS
Corrosion control, composites, sealants, primers, topcoats, torque tools, Microsoft Office`,
  },
  federal: {
    posting: `Logistics Management Specialist, GS-0346-11 (EXAMPLE ANNOUNCEMENT)
Department of the Air Force - Hill AFB, UT

Duties:
- Plan and coordinate depot maintenance support for aircraft weapon systems
- Analyze supply chain data to identify parts shortages and recommend corrective action
- Prepare briefings and reports for senior leaders

Qualifications:
You must have one year of specialized experience equivalent to at least the GS-09 level. Specialized experience is defined as: experience analyzing logistics and supply chain data to resolve parts shortages; coordinating depot maintenance schedules with program offices; and preparing written reports and briefings on weapon system sustainment.

Conditions of Employment:
- U.S. citizenship required
- Must be able to obtain and maintain a Secret clearance

How You Will Be Evaluated:
Your resume must support your answers to the assessment questionnaire.`,
    resume: `TAYLOR EXAMPLE
Layton, UT | 801-555-0199 | taylor.example@email.com
U.S. Citizen

WORK EXPERIENCE
Supply Analyst, Example Logistics Inc. - Hill AFB, UT
04/2021 - Present | 40 hours per week
- Track parts shortages for F-16 depot maintenance and recommend fixes to the program office
- Build weekly Excel reports on supply data for maintenance supervisors
- Coordinate shipping schedules with vendors

Inventory Specialist, Example Warehouse Co. - Ogden, UT
2017 - 2021
- Managed inventory for a 40,000 sq ft warehouse
- Trained 6 new employees on receiving procedures

EDUCATION
Bachelor of Science, Business Management - Weber State University, 2017

SKILLS
Excel, inventory management, scheduling, customer service`,
  },
};

function mount(doc) {
  const start = () => {
    const form = doc.getElementById('rc-form');
    if (!form) return;
    const $ = (id) => doc.getElementById(id);
    const posting = $('rc-posting'), resume = $('rc-resume'), out = $('rc-results'), err = $('rc-error');
    const mode = () => (form.querySelector('input[name=mode]:checked') || {}).value || 'contractor';
    form.hidden = false;
    const ns = $('rc-noscript'); if (ns) ns.hidden = true;

    function run(fromExample) {
      const r = analyze(posting.value, resume.value, mode());
      if (r.error) { err.textContent = r.error; err.hidden = false; (r.error.includes('posting') ? posting : resume).focus(); return; }
      err.hidden = true;
      out.innerHTML = renderResults(r);
      out.hidden = false;
      // Counts that a check ran and which kind; nothing from the posting or resume.
      if (typeof self.gtag === 'function' && !fromExample) self.gtag('event', 'resume_check', { mode: r.mode });
      const cp = $('rc-copy');
      if (cp) cp.addEventListener('click', () => copy(r.missing.map((k) => k.display).join(', '), cp));
      $('rc-again').addEventListener('click', () => { posting.value = ''; out.hidden = true; posting.focus(); });
      const head = out.querySelector('h2');
      if (head) { head.tabIndex = -1; head.focus({ preventScroll: true }); }
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    function copy(text, btn) {
      const done = () => { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = 'Copy List'; }, 1800); };
      const fallback = () => {
        const ta = doc.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.className = 'rc-offscreen';
        doc.body.appendChild(ta); ta.select();
        try { doc.execCommand('copy'); done(); } catch (e) { /* nothing to do */ }
        ta.remove();
      };
      if (navigator.clipboard && self.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    }

    form.addEventListener('submit', (e) => { e.preventDefault(); run(false); });
    form.querySelectorAll('input[name=mode]').forEach((radio) => radio.addEventListener('change', () => { if (!out.hidden) run(true); }));
    $('rc-example').addEventListener('click', () => {
      const ex = EXAMPLES[mode()];
      posting.value = ex.posting; resume.value = ex.resume;
      run(true);
    });
    $('rc-clear').addEventListener('click', () => { posting.value = ''; resume.value = ''; out.hidden = true; err.hidden = true; posting.focus(); });
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();
}

return { analyze, renderResults, clean, stem, TERMS, EXAMPLES, mount };
});
