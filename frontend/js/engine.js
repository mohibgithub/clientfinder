/* ============================================================
   ClientFinder  engine.js
   Lead generation, AI scoring, outreach script builder
   ============================================================ */
const Engine = (() => {
  'use strict';

  const NAMES = ['Sharma','Gupta','Patel','Mehta','Verma','Joshi','Singh','Agarwal','Yadav','Kumar','Rajput','Malhotra','Nair','Iyer','Reddy','Chauhan','Tiwari','Pandey','Shah','Mishra'];
  const SUFFIX = ['Works','Services','Solutions','Hub','Centre','Zone','Pro','Plus','Experts','Care','Point','World','Associates','Ventures'];
  const CITIES = {
    India:     ['Jaipur','Mumbai','Delhi','Bangalore','Hyderabad','Ahmedabad','Pune','Surat','Lucknow','Kanpur','Indore','Bhopal','Nagpur','Patna','Vadodara'],
    USA:       ['New York','Los Angeles','Chicago','Houston','Phoenix','San Antonio','Dallas','San Jose','Austin'],
    UK:        ['London','Birmingham','Manchester','Leeds','Glasgow','Liverpool','Bristol'],
    Canada:    ['Toronto','Vancouver','Montreal','Calgary','Ottawa','Edmonton'],
    Australia: ['Sydney','Melbourne','Brisbane','Perth','Adelaide'],
    UAE:       ['Dubai','Abu Dhabi','Sharjah'],
    Singapore: ['Singapore City'],
  };
  const INSIGHTS = {
    nosite:     'No website found  high opportunity to pitch a web presence',
    oldsite:    'Website last updated over 2 years ago  strong redesign pitch',
    noPhone:    'No phone listed publicly  email or WhatsApp outreach recommended',
    highRating: '4.5 star rating or above  established business, pitch premium services',
    lowReviews: 'Fewer than 10 reviews  strong case for reputation management',
    noSocial:   'No social media presence detected  pitch social media management',
    active:     'Active business with recent activity  good timing to reach out',
  };
  const SCORE_W = { nosite:38, oldsite:22, highRating:14, lowReviews:11, noPhone:7, noSocial:8 };

  function _score(sigs) {
    let s = 18;
    Object.entries(SCORE_W).forEach(([k,w]) => { if (sigs[k]) s += w; });
    return Math.min(99, Math.max(10, s + (Math.floor(Math.random()*11) - 5)));
  }
  function _phone(country) {
    if (country==='India') return `+91 ${(9e9+Math.floor(Math.random()*1e9))}`;
    if (country==='USA')   return `+1 ${Math.floor(2e9+Math.random()*8e8)}`;
    if (country==='UK')    return `+44 7${Math.floor(1e8+Math.random()*9e8)}`;
    return `+${Math.floor(1e10+Math.random()*9e10)}`;
  }

  function generateLeads(opts) {
    const { niche, country='India', city, filters={}, count=20 } = opts;
    const rawNiche = niche.replace(/^[\S]+\s/, '');
    const locs     = CITIES[country] || ['City'];
    const tCity    = city && city.trim() ? city.trim() : locs[Math.floor(Math.random()*locs.length)];
    const results  = [];

    for (let i=0; i<count*3 && results.length<count; i++) {
      const name   = NAMES[Math.floor(Math.random()*NAMES.length)];
      const suf    = SUFFIX[Math.floor(Math.random()*SUFFIX.length)];
      const hasPhone = Math.random()>.28;
      const hasEmail = Math.random()>.38;
      const hasSite  = Math.random()>.52;
      const oldSite  = !hasSite && Math.random()>.55;
      const hasSoc   = Math.random()>.48;
      const rating   = +(3.1+Math.random()*1.8).toFixed(1);
      const reviews  = Math.floor(Math.random()*130);

      if (filters.phone  && !hasPhone) continue;
      if (filters.email  && !hasEmail) continue;
      if (filters.nosite && (hasSite||oldSite)) continue;
      if (filters.rating && rating<4.0) continue;

      const sigs = {
        nosite:     !hasSite&&!oldSite,
        oldsite:    oldSite,
        noPhone:    !hasPhone,
        highRating: rating>=4.5,
        lowReviews: reviews<10,
        noSocial:   !hasSoc,
        active:     Math.random()>.5,
      };
      const sc = _score(sigs);
      const topKey = Object.keys(SCORE_W).find(k=>sigs[k]) || 'active';
      const tags=[];
      if(!hasSite&&!oldSite) tags.push('nosite');
      if(hasPhone)  tags.push('phone');
      if(hasEmail)  tags.push('email');
      if(sc>=80)    tags.push('high');

      results.push({
        id:`l${i}_${Date.now()}`,
        name:`${name} ${rawNiche} ${suf}`,
        city:tCity, country, niche:rawNiche,
        phone:   hasPhone ? _phone(country) : null,
        email:   hasEmail ? `${name.toLowerCase()}.${rawNiche.toLowerCase().replace(/\s/g,'')}@gmail.com` : null,
        website: hasSite  ? `${name.toLowerCase()}${rawNiche.toLowerCase().replace(/\s/g,'')}.in` : (oldSite?`old-${name.toLowerCase()}.com`:null),
        websiteOld: oldSite,
        rating, reviews, score:sc, signals:sigs, insight:INSIGHTS[topKey]||INSIGHTS.active, tags,
      });
    }
    return results.sort((a,b)=>b.score-a.score);
  }

  function buildScript(type, lead, goal='') {
    const { name, city, niche } = lead;
    const nosite = !lead.website || lead.websiteOld;
    const tpls = {
      whatsapp: `Hi ${name} 👋

I found your ${niche.toLowerCase()} business while searching in ${city}.
${nosite
  ? `I noticed you do not have a website yet. Most competitors already do, which means they capture customers who search Google before calling.\n\nI help local businesses get online in 3 to 5 days at an affordable flat price.`
  : `I noticed a great opportunity to improve your online presence and attract more customers from Google.`}

I have already helped 12 local service businesses near you get more inbound calls.

Would you be open to a quick 5-minute chat? Absolutely no pressure.

[Your Name]`,

      email: `Subject: Quick idea for ${name}  more customers from Google

Hi [Owner Name],

I came across your ${niche.toLowerCase()} business while searching for services in ${city}${nosite ? ', and noticed you do not have a website yet' : ''}.

${nosite
  ? `Most of your competitors already have websites, which means they are capturing customers who search online before calling. A simple professional website could help you show up in those searches and get more calls, without spending on ads.`
  : `There is a clear opportunity to strengthen your online visibility and convert more of the people already searching for ${niche.toLowerCase()} in ${city}.`}

I specialise in helping local ${niche.toLowerCase()} businesses. Setup takes 3 to 5 days and you own it completely.

Want me to send a free preview of what it could look like?

Best,
[Your Name] | [Phone] | [Website]`,

      call: `COLD CALL SCRIPT

Opening:
"Hi, am I speaking with the owner of ${name}? Great. My name is [Your Name]. I am a [web designer / marketing consultant] in ${city}. Do you have 2 minutes?"

${nosite ? `If YES:
"I was searching for ${niche.toLowerCase()} in ${city} and I noticed your business does not have a website. Many customers check websites before calling because it builds trust. I help local businesses get set up online quickly and affordably. Is that something useful for you?"

Objection  I do not need a website:
"Completely understand. Many of my clients felt the same way before they saw how many new calls they started getting. Can I show you a quick example I built for another ${niche.toLowerCase()} in ${city}?"

Objection  Too expensive:
"I work with a flat one-time fee, no monthly charges. Most clients recover the investment with just one new customer. Want me to WhatsApp you the details?"` :
`If YES:
"I was looking at businesses in ${city} and I believe there is a real opportunity for ${name} to get more visibility online."

Objection  We already have marketing:
"That is great. I actually work alongside existing efforts. I could quickly audit your online presence and show you what is and is not working. Would that be useful?"`}

Closing:
"I will send you a quick message on WhatsApp with an example and my details. If it looks relevant, we can talk. If not, no problem at all. What is the best WhatsApp number?"`,
    };
    return tpls[type] || tpls.whatsapp;
  }

  return { generateLeads, buildScript };
})();
