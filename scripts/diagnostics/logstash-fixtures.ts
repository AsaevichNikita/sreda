import pluginCases from "./logstash-plugin-cases.json" with {type:"json"};
import {logstashSyntaxCases} from "./logstash-syntax-cases";

type FixtureValue=string|number|boolean|null|FixtureValue[]|{[key:string]:FixtureValue};
type PluginCase={bad?:FixtureValue;good:FixtureValue;base:Record<string,FixtureValue>;fix?:string|null;cause:string};
const syntax=logstashSyntaxCases;
const configured=Object.entries(pluginCases as Record<string,PluginCase>).map(([code,test])=>{
  const [rule,section,plugin,field]=code.split("/");
  const render=(settings:Record<string,FixtureValue>)=>{
    const value=(data:FixtureValue):string=>Array.isArray(data)?"["+data.map(value).join(", ")+"]":
      data&&typeof data==="object"?"{ "+Object.entries(data).map(([key,v])=>JSON.stringify(key)+" => "+value(v)).join(" ")+" }":
        JSON.stringify(data);
    const lines=Object.entries(settings).map(([key,v])=>key+" => "+value(v)).join("\n  ");
    const stanza=plugin+" {\n  "+lines+"\n}";
    return section==="codec"?"input { stdin { codec => "+stanza+" } }\noutput { stdout {} }\n":
      (section==="input"?"":"input { stdin {} }\n")+section+" { "+stanza+" }\n"+
      (section==="output"?"":"output { stdout {} }\n");
  };
  const corrected=rule==="unknown"?test.fix!:field;
  const before=render(rule==="required"?test.base:{...test.base,[field]:test.bad!});
  const after=render({...test.base,[corrected]:test.good});
  return {...test,code,before,after,
    action:test.fix?{ru:"Заменить на "+test.fix,en:"Replace with "+test.fix}:undefined};
});
export const logstashFixtureInput={syntax,cases:configured};
export const logstashCases=[
  ...syntax.map(({code,before,after,fix})=>({code,before,after,fix,cause:"syntax/"+code})),
  ...configured.map(({code,before,after,action:fix,cause})=>({code,before,after,fix,cause})),
];
