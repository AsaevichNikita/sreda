// Paired declarations. The last expression exercises the corrected model,
// serializer or validator through its public API.
export const usageImports = `from datetime import date
from typing import Annotated, Callable, ClassVar, Literal, Self, TypedDict, Unpack
from pydantic import (AliasChoices, BaseModel, ConfigDict, Discriminator, Field, FutureDate, RootModel, Tag, TypeAdapter,
                      create_model, dataclasses, field_serializer, field_validator, model_serializer, root_validator,
                      validate_call, validator, with_config)
from pydantic.json_schema import GenerateJsonSchema
import pydantic, pydantic_core
assert (pydantic.__version__,pydantic_core.__version__)==("2.14.4","2.50.5")
`;
const model = (body: string) =>
  "class Record(BaseModel):\n" +
  body
    .split("\n")
    .map((s) => "    " + s)
    .join("\n");
const field = (decorator: string, signature = "cls,v", value = "v") =>
  model(
    "value:int\n" +
      decorator +
      "\ndef check(" +
      signature +
      "):\n    return " +
      value,
  );
const goodField = field("@field_validator('value')");
const checkField = "assert Record(value=2).value==2";
const choice = (cat: string, dog = "kind:Literal['dog']", extra = "") =>
  [
    "class Cat(BaseModel):",
    ...cat.split("\n").map((s) => "    " + s),
    "class Dog(BaseModel):",
    ...dog.split("\n").map((s) => "    " + s),
    model("animal:Cat|Dog=Field(discriminator='kind')"),
    extra,
  ].join("\n");
const cats = choice("kind:Literal['cat']");
const checkCat = "assert isinstance(Record(animal={'kind':'cat'}).animal,Cat)";
const frozen = "model_config=ConfigDict(frozen=True)";
const serial = (signature: string) =>
  model(
    "value:int\n@field_serializer('value')\ndef output(" +
      signature +
      "):\n    return 3",
  );
const goodSerial = serial("self,v");
const checkSerial = "assert Record(value=1).model_dump()=={'value':3}";
export const usageCases = [
  [
    "circular-reference-schema",
    "type Tree = Tree\nTypeAdapter(Tree).json_schema()",
    "type Tree = list[Tree] | None\nadapter=TypeAdapter(Tree)",
    "assert adapter.validate_python([None])==[None]",
  ],
  [
    "unevaluable-type-annotation",
    model("date:date=Field(description='A date')"),
    "from datetime import date as Date\n" +
      model("date:Date=Field(description='A date')"),
    "assert Record(date='2026-01-01').date==Date(2026,1,1)",
  ],
  [
    "class-not-fully-defined",
    model("value:'Later'") + "\nRecord(value=2)",
    model("value:'Later'") + "\nLater=int\nRecord.model_rebuild()",
    checkField,
  ],
  [
    "undefined-annotation",
    model("value:'Later'") + "\nRecord.model_rebuild()",
    model("value:'Later'") + "\nLater=int\nRecord.model_rebuild()",
    checkField,
  ],
  [
    "base-model-instantiated",
    "row=BaseModel()",
    model("value:int") + "\nrow=Record(value=2)",
    "assert row.value==2",
  ],
  [
    "decorator-invalid-fields",
    field("@field_validator(['value'])"),
    goodField,
    checkField,
  ],
  [
    "decorator-missing-arguments",
    field("@field_validator"),
    goodField,
    checkField,
  ],
  [
    "decorator-missing-field",
    field("@field_validator('absent')"),
    goodField,
    checkField,
  ],
  [
    "validator-instance-method",
    field("@field_validator('value')", "self,v"),
    goodField,
    checkField,
  ],
  [
    "validator-input-type",
    field("@field_validator('value',mode='after',json_schema_input_type=int)"),
    goodField,
    checkField,
  ],
  [
    "validator-signature",
    field("@field_validator('value')", "cls", "2"),
    goodField,
    checkField,
  ],
  [
    "validator-field-config-info",
    field("@validator('value')", "cls,v,field"),
    goodField,
    checkField,
  ],
  [
    "validator-v1-signature",
    field("@validator('value')", "cls,v,unknown"),
    goodField,
    checkField,
  ],
  [
    "root-validator-pre-skip",
    model(
      "value:int\n@root_validator\ndef check(cls,values):\n    return values",
    ),
    model(
      "value:int\n@root_validator(skip_on_failure=True)\ndef check(cls,values):\n    return values",
    ),
    checkField,
  ],
  ["field-serializer-signature", serial(""), goodSerial, checkSerial],
  [
    "multiple-field-serializers",
    goodSerial +
      "\n    @field_serializer('value')\n    def another(self,v): return v",
    goodSerial,
    checkSerial,
  ],
  [
    "model-serializer-instance-method",
    model(
      "value:int\n@model_serializer\n@staticmethod\ndef output(): return {}",
    ),
    model(
      "value:int\n@model_serializer\ndef output(self): return {'n':self.value}",
    ),
    "assert Record(value=3).model_dump()=={'n':3}",
  ],
  [
    "model-serializer-signature",
    model("value:int\n@model_serializer\ndef output(self,a,b,c): return {}"),
    model(
      "value:int\n@model_serializer\ndef output(self): return {'n':self.value}",
    ),
    "assert Record(value=3).model_dump()=={'n':3}",
  ],
  ["discriminator-no-field", choice("species:Literal['cat']"), cats, checkCat],
  [
    "discriminator-alias-type",
    choice(
      "kind:Literal['cat']=Field(validation_alias=AliasChoices('kind','type'))",
    ),
    cats,
    checkCat,
  ],
  [
    "discriminator-alias",
    choice("kind:Literal['cat']=Field(alias='species')"),
    cats,
    checkCat,
  ],
  ["discriminator-needs-literal", choice("kind:str"), cats, checkCat],
  [
    "discriminator-validator",
    choice(
      "kind:Literal['cat']\n@field_validator('kind',mode='before')\ndef normalize(cls,v): return v",
    ),
    cats,
    checkCat,
  ],
  [
    "callable-discriminator-no-tag",
    "adapter=TypeAdapter(Annotated[str|int,Discriminator(lambda v:type(v).__name__)])",
    "adapter=TypeAdapter(Annotated[Annotated[str,Tag('str')]|Annotated[int,Tag('int')],Discriminator(lambda v:type(v).__name__)])",
    "assert adapter.validate_python(2)==2",
  ],
  [
    "model-field-overridden",
    model("value:int") + "\nclass Child(Record):\n    value=2",
    model("value:int") + "\nclass Child(Record):\n    value:int=2",
    "assert Child().value==2",
  ],
  [
    "model-field-missing-annotation",
    model("value=2"),
    model("value:int=2"),
    "assert Record().value==2",
  ],
  [
    "config-both",
    model("value:int\n" + frozen + "\nclass Config:\n    frozen=True"),
    model("value:int\n" + frozen),
    checkField,
  ],
  [
    "removed-kwargs",
    model("value:str=Field(regex='^ok')"),
    model("value:str=Field(pattern='^ok')"),
    "assert Record(value='ok').value=='ok'",
  ],
  [
    "custom-json-schema",
    model(
      "value:int\n@classmethod\ndef __modify_schema__(cls,s):s['title']='Row'",
    ),
    model("value:int\nmodel_config=ConfigDict(title='Row')"),
    "assert Record.model_json_schema()['title']=='Row'",
  ],
  [
    "invalid-for-json-schema",
    model("value:Callable[[],int]") + "\nRecord.model_json_schema()",
    model("value:int"),
    "assert 'value' in Record.model_json_schema()['properties']",
  ],
  [
    "json-schema-already-used",
    "gen=GenerateJsonSchema()\nschema=TypeAdapter(int).core_schema\ngen.generate(schema)\ngen.generate(schema)",
    "schema=TypeAdapter(int).core_schema\nfor _ in range(2):\n    output=GenerateJsonSchema().generate(schema)",
    "assert output['type']=='integer'",
  ],
  [
    "schema-for-unknown-type",
    "class Widget: pass\n" + model("item:Widget"),
    "class Widget: pass\n" +
      model(
        "model_config=ConfigDict(arbitrary_types_allowed=True)\nitem:Widget",
      ),
    "assert isinstance(Record(item=Widget()).item,Widget)",
  ],
  [
    "import-error",
    "from pydantic import ConstrainedStr",
    "adapter=TypeAdapter(Annotated[str,Field(min_length=2)])",
    "assert adapter.validate_python('ok')=='ok'",
  ],
  [
    "create-model-field-definitions",
    "Record=create_model('Record',value=(int,2,3))",
    "Record=create_model('Record',value=(int,2))",
    "assert Record().value==2",
  ],
  [
    "create-model-namespace",
    "Record=create_model('Record',value=(int,2),__namespace__={'value':1})",
    "Record=create_model('Record',value=(int,2))",
    "assert Record().value==2",
  ],
  [
    "invalid-annotated-type",
    model("value:Annotated[str,FutureDate()]"),
    model("value:Annotated[date,FutureDate()]"),
    "assert Record(value=date.max).value==date.max",
  ],
  [
    "type-adapter-config-unused",
    model("value:int") +
      "\nadapter=TypeAdapter(Record,config=ConfigDict(strict=True))",
    model("model_config=ConfigDict(strict=True)\nvalue:int") +
      "\nadapter=TypeAdapter(Record)",
    "assert adapter.validate_python({'value':2}).value==2",
  ],
  [
    "root-model-extra",
    "class Record(RootModel[int]):\n    model_config=ConfigDict(extra='allow')",
    "class Record(RootModel[int]): pass",
    "assert Record(3).root==3",
  ],
  [
    "dataclass-init-false-extra-allow",
    "@dataclasses.dataclass(config=ConfigDict(extra='allow'))\nclass Record:\n    value:int=Field(init=False,default=2)",
    "@dataclasses.dataclass(config=ConfigDict(extra='forbid'))\nclass Record:\n    value:int=Field(init=False,default=2)",
    "assert Record().value==2",
  ],
  [
    "clashing-init-and-init-var",
    "@dataclasses.dataclass\nclass Record:\n    value:int=Field(init=False,init_var=True,default=2)",
    "@dataclasses.dataclass\nclass Record:\n    value:int=Field(init=False,default=2)",
    "assert Record().value==2",
  ],
  [
    "model-config-invalid-field-name",
    model("model_config:str"),
    model("config_name:str"),
    "assert Record(config_name='main').config_name=='main'",
  ],
  [
    "with-config-on-model",
    "@with_config(ConfigDict(strict=True))\n" + model("value:int"),
    model("model_config=ConfigDict(strict=True)\nvalue:int"),
    checkField,
  ],
  [
    "dataclass-on-model",
    "@dataclasses.dataclass\n" + model("value:int"),
    model("value:int"),
    checkField,
  ],
  [
    "validate-call-type",
    "@validate_call\nclass Operation:\n    def __call__(self,n:int): return n",
    "class Operation:\n    @validate_call\n    def __call__(self,n:int): return n",
    "assert Operation()('2')==2",
  ],
  [
    "unpack-typed-dict",
    "@validate_call\ndef options(**args:Unpack[int]): return args",
    "class Params(TypedDict):\n    n:int\n@validate_call\ndef options(**args:Unpack[Params]): return args",
    "assert options(n=3)=={'n':3}",
  ],
  [
    "overlapping-unpack-typed-dict",
    "class Params(TypedDict):\n    n:int\n@validate_call\ndef options(n:int,**args:Unpack[Params]): return args",
    "class Params(TypedDict):\n    count:int\n@validate_call\ndef options(n:int,**args:Unpack[Params]): return args",
    "assert options(0,count=3)=={'count':3}",
  ],
  [
    "invalid-self-type",
    "adapter=TypeAdapter(Self)",
    "adapter=TypeAdapter(int)",
    "assert adapter.validate_python('2')==2",
  ],
  [
    "validate-by-alias-and-name-false",
    model(
      "model_config=ConfigDict(validate_by_alias=False,validate_by_name=False)\nvalue:int",
    ),
    model(
      "model_config=ConfigDict(validate_by_alias=False,validate_by_name=True)\nvalue:int",
    ),
    checkField,
  ],
] as const;
