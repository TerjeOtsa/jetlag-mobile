module.exports=[3883,a=>{"use strict";var b=a.i(1775),c=a.i(390),d=a.i(3801),e=a.i(6647),f=a.i(557),g=a.i(8171),h=a.i(4734),i=a.i(7669);let j=`{
  "mode": "tag_across_transit",
  "name": "Custom Tag Ruleset",
  "version": 1,
  "tagAcrossTransit": {
    "runnerHeadStartSeconds": 300,
    "vetoPenaltySeconds": 1800,
    "powerUpCostCoins": 250,
    "powerUpMode": "double_next_reward",
    "tagRadiusMeters": 50,
    "tagDurationSeconds": 10,
    "enableFareCost": false,
    "farePerBoardingCoins": 0,
    "allowTransit": true,
    "runnerRevealPolicy": {
      "mode": "fuzzy",
      "delaySeconds": 180,
      "fuzzMeters": 200,
      "windows": [],
      "perPlayer": {}
    }
  }
}`;function k(){let[a,b]=(0,i.useState)(j),[c,d]=(0,i.useState)(null),[e,f]=(0,i.useState)(""),[k,l]=(0,i.useState)([]),m=process.env.NEXT_PUBLIC_API_URL??"http://localhost:3001",n=async()=>{d("Loading rulesets...");let a=await fetch(`${m}/rulesets`,{headers:{Authorization:`Bearer ${e}`}});if(!a.ok)return void d("Failed to load rulesets.");let b=await a.json();l(b),d(`Loaded ${b.length} rulesets.`)},o=async()=>{try{let b=JSON.parse(a);if(!(await fetch(`${m}/rulesets`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${e}`},body:JSON.stringify(b)})).ok)return void d("Failed to save ruleset.");d("Ruleset saved."),await n()}catch(a){d("Invalid JSON: "+a.message)}};return(0,g.jsxs)("div",{children:[(0,g.jsxs)("header",{children:[(0,g.jsxs)("div",{children:[(0,g.jsx)("h1",{children:"Ruleset Editor"}),(0,g.jsx)("small",{children:"Design and validate versioned rulesets for each mode."})]}),(0,g.jsxs)("nav",{children:[(0,g.jsx)(h.default,{href:"/",children:"Home"}),(0,g.jsx)(h.default,{href:"/matches",children:"Matches"}),(0,g.jsx)(h.default,{href:"/content",children:"Content Packs"})]})]}),(0,g.jsxs)("main",{className:"main",children:[(0,g.jsxs)("section",{className:"card",children:[(0,g.jsx)("label",{children:"Auth Token"}),(0,g.jsx)("input",{value:e,onChange:a=>f(a.target.value),placeholder:"Bearer token"}),(0,g.jsx)("div",{style:{marginTop:12,display:"flex",gap:12},children:(0,g.jsx)("button",{onClick:n,children:"Load Rulesets"})})]}),(0,g.jsxs)("section",{className:"card",children:[(0,g.jsx)("label",{children:"Ruleset JSON"}),(0,g.jsx)("textarea",{rows:18,value:a,onChange:a=>b(a.target.value)}),(0,g.jsxs)("div",{style:{marginTop:12,display:"flex",gap:12},children:[(0,g.jsx)("button",{onClick:()=>{try{JSON.parse(a),d("Valid JSON. Ready to save.")}catch(a){d("Invalid JSON: "+a.message)}},children:"Validate JSON"}),(0,g.jsx)("button",{className:"secondary",onClick:o,children:"Save to API"})]}),c&&(0,g.jsx)("p",{children:(0,g.jsx)("small",{children:c})})]}),(0,g.jsxs)("section",{className:"card",children:[(0,g.jsx)("h2",{children:"Existing Rulesets"}),0===k.length&&(0,g.jsx)("small",{children:"No rulesets loaded yet."}),k.map(a=>(0,g.jsxs)("div",{style:{marginTop:12},children:[(0,g.jsx)("strong",{children:a.name}),(0,g.jsx)("div",{children:(0,g.jsxs)("small",{children:["Mode: ",a.mode," · Version: ",a.version]})}),(0,g.jsx)("div",{children:(0,g.jsxs)("small",{children:["ID: ",a.id]})})]},a.id))]})]})]})}a.s(["default",()=>k],5561);var l=a.i(5561),m=a.i(8587);let n=(0,d.hoist)(l,"default"),o=(0,d.hoist)(l,"getStaticProps"),p=(0,d.hoist)(l,"getStaticPaths"),q=(0,d.hoist)(l,"getServerSideProps"),r=(0,d.hoist)(l,"config"),s=(0,d.hoist)(l,"reportWebVitals"),t=(0,d.hoist)(l,"unstable_getStaticProps"),u=(0,d.hoist)(l,"unstable_getStaticPaths"),v=(0,d.hoist)(l,"unstable_getStaticParams"),w=(0,d.hoist)(l,"unstable_getServerProps"),x=(0,d.hoist)(l,"unstable_getServerSideProps"),y=new b.PagesRouteModule({definition:{kind:c.RouteKind.PAGES,page:"/rulesets",pathname:"/rulesets",bundlePath:"",filename:""},distDir:".next-admin",relativeProjectDir:"",components:{App:f.default,Document:e.default},userland:l}),z=(0,m.getHandler)({srcPage:"/rulesets",config:r,userland:l,routeModule:y,getStaticPaths:p,getStaticProps:o,getServerSideProps:q});a.s(["config",0,r,"default",0,n,"getServerSideProps",0,q,"getStaticPaths",0,p,"getStaticProps",0,o,"handler",0,z,"reportWebVitals",0,s,"routeModule",0,y,"unstable_getServerProps",0,w,"unstable_getServerSideProps",0,x,"unstable_getStaticParams",0,v,"unstable_getStaticPaths",0,u,"unstable_getStaticProps",0,t],3883)}];

//# sourceMappingURL=f0c99_next_dist_esm_build_templates_pages_0ecfff24.js.map