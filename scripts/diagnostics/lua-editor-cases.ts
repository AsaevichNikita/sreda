// Distinct LuaLS rules from the shipped server and its diagnostic reference.
// Each correction retains the construct that produced the original warning.
export const luaCases: [string, string, string][] = [
  [
    "count-down-loop",
    "for i=4,1 do print(i) end",
    "for i=4,1,-1 do print(i) end",
  ],
  [
    "ambiguity-1",
    "local function nextn(n) return n or 0 + 1 end\nreturn nextn",
    "local function nextn(n) return (n or 0) + 1 end\nreturn nextn",
  ],
  [
    "duplicate-index",
    'return { name="one", name="two" }',
    'return { first="one", last="two" }',
  ],
  [
    "unused-label",
    "local x=1\n::done::\nreturn x",
    "local x=1\ngoto done\n::done::\nreturn x",
  ],
  [
    "unused-function",
    "local function sum(a,b) return a+b end\nreturn 0",
    "local function sum(a,b) return a+b end\nreturn sum(1,2)",
  ],
  [
    "unused-vararg",
    "local function pick(...) return 1 end\nreturn pick",
    "local function pick(...) return select(1,...) end\nreturn pick",
  ],
  [
    "lowercase-global",
    "counter = 1\nreturn counter",
    "local counter = 1\nreturn counter",
  ],
  [
    "global-in-nil-env",
    "local _ENV = nil\nreturn environment_value",
    "local _ENV = {environment_value=2}\nreturn environment_value",
  ],
  [
    "close-non-object",
    "local resource <close> = 2\nreturn resource",
    "local resource <close> = setmetatable({}, {__close=function() end})\nreturn resource",
  ],
  ["redundant-value", "local n=1,2\nreturn n", "local n,m=1,2\nreturn n,m"],
  [
    "unbalanced-assignments",
    "local n,m=1\nreturn n,m",
    "local n,m=1,2\nreturn n,m",
  ],
  [
    "redefined-local",
    "local n=1\nlocal n=n+1\nreturn n",
    "local n=1\nn=n+1\nreturn n",
  ],
  [
    "duplicate-doc-alias",
    "---@alias Value string\n---@alias Value number\nreturn 1",
    "---@alias Value string|number\nreturn 1",
  ],
  [
    "duplicate-doc-field",
    "---@class Box\n---@field size number\n---@field size string\nlocal box={}\nreturn box",
    "---@class Box\n---@field size number\n---@field label string\nlocal box={}\nreturn box",
  ],
  [
    "undefined-doc-name",
    "---@type MissingKind\nlocal n=1\nreturn n",
    "---@alias MissingKind integer\n---@type MissingKind\nlocal n=1\nreturn n",
  ],
  [
    "undefined-doc-param",
    "---@param count integer\nlocal function copy(n) return n end\nreturn copy",
    "---@param n integer\nlocal function copy(n) return n end\nreturn copy",
  ],
  [
    "unknown-cast-variable",
    "local value=1\n---@cast vale integer\nreturn value",
    "local value=1\n---@cast value integer\nreturn value",
  ],
  [
    "unknown-diag-code",
    "---@diagnostic disable-next-line:unused-thing\nlocal x=1\nreturn x",
    "---@diagnostic disable-next-line:unused-local\nlocal x=1\nreturn x",
  ],
  [
    "missing-parameter",
    "---@param a string\n---@param b string\nlocal function join(a,b) return a..b end\nreturn join('a')",
    "---@param a string\n---@param b string\nlocal function join(a,b) return a..b end\nreturn join('a','b')",
  ],
  [
    "redundant-parameter",
    "local function id(a) return a end\nreturn id(1,2)",
    "local function id(a) return a end\nreturn id(1)",
  ],
  [
    "missing-return",
    "---@return integer\nlocal function port() print('port') end\nreturn port",
    "---@return integer\nlocal function port() print('port') return 80 end\nreturn port",
  ],
  [
    "return-type-mismatch",
    "---@return integer\nlocal function port() return '80' end\nreturn port",
    "---@return integer\nlocal function port() return 80 end\nreturn port",
  ],
  [
    "param-type-mismatch",
    "---@param port integer\nlocal function check(port) return port end\nreturn check('80')",
    "---@param port integer\nlocal function check(port) return port end\nreturn check(80)",
  ],
  [
    "assign-type-mismatch",
    "---@type integer\nlocal port='80'\nreturn port",
    "---@type integer\nlocal port=80\nreturn port",
  ],
  [
    "discard-returns",
    "---@nodiscard\nlocal function total() return 3 end\ntotal()",
    "---@nodiscard\nlocal function total() return 3 end\nreturn total()",
  ],
  [
    "code-after-break",
    "while true do break; print(1) end",
    "while true do print(1); break end",
  ],
  ["trailing-space", "local x=1  \nreturn x", "local x=1\nreturn x"],
  [
    "circle-doc-class",
    "---@class Parent:Child\nlocal parent={}\n---@class Child:Parent\nlocal child={}\nreturn parent,child",
    "---@class Parent\nlocal parent={}\n---@class Child:Parent\nlocal child={}\nreturn parent,child",
  ],
  [
    "undefined-doc-class",
    "---@class Client:Transport\nlocal client={}\nreturn client",
    "---@class Transport\nlocal transport={}\n---@class Client:Transport\nlocal client={}\nreturn client,transport",
  ],
  [
    "doc-field-no-class",
    "---@field port integer\nlocal options={}\nreturn options",
    "---@class Options\n---@field port integer\nlocal options={}\nreturn options",
  ],
  [
    "duplicate-doc-param",
    "---@param port integer\n---@param port integer\nlocal function connect(port,timeout) return port,timeout end\nreturn connect",
    "---@param port integer\n---@param timeout integer\nlocal function connect(port,timeout) return port,timeout end\nreturn connect",
  ],
  [
    "unknown-operator",
    "---@class Sample\n---@operator addd(Sample):Sample\nlocal sample={}\nreturn sample",
    "---@class Sample\n---@operator add(Sample):Sample\nlocal sample={}\nreturn sample",
  ],
  [
    "cast-type-mismatch",
    "---@type boolean\nlocal flag=true\n---@cast flag string\nreturn flag",
    "---@type boolean|string\nlocal flag=true\n---@cast flag boolean\nreturn flag",
  ],
  [
    "redundant-return",
    "local function echo(n) print(n); return end\nreturn echo",
    "local function echo(n) print(n) end\nreturn echo",
  ],
  [
    "redundant-return-value",
    "---@return string\nlocal function name() return 'one','two' end\nreturn name",
    "---@return string,string\nlocal function name() return 'one','two' end\nreturn name",
  ],
  [
    "missing-return-value",
    "---@return string,integer\nlocal function name() return 'one' end\nreturn name",
    "---@return string,integer\nlocal function name() return 'one',1 end\nreturn name",
  ],
  [
    "undefined-field",
    "---@class Address\n---@field port integer\nlocal a={port=80}\nreturn a.prt",
    "---@class Address\n---@field port integer\nlocal a={port=80}\nreturn a.port",
  ],
  [
    "missing-fields",
    "---@class Address\n---@field port integer\n---@type Address\nlocal a={}\nreturn a",
    "---@class Address\n---@field port integer\n---@type Address\nlocal a={port=80}\nreturn a",
  ],
  [
    "need-check-nil",
    "---@param a table|nil\nlocal function port(a) return a.port end\nreturn port",
    "---@param a table|nil\nlocal function port(a) return a and a.port end\nreturn port",
  ],
  [
    "duplicate-set-field",
    "---@class Box\nlocal box={}\nfunction box:size() return 1 end\nfunction box:size() return 2 end\nreturn box",
    "---@class Box\nlocal box={}\nfunction box:min() return 1 end\nfunction box:max() return 2 end\nreturn box",
  ],
  [
    "deprecated",
    "local api={}\n---@deprecated\nfunction api.old() return 1 end\nfunction api.current() return 2 end\nreturn api.old()",
    "local api={}\n---@deprecated\nfunction api.old() return 1 end\nfunction api.current() return 2 end\nreturn api.current()",
  ],
  [
    "invisible",
    "---@class Account\n---@field private pin integer\nlocal Account={}\nfunction Account:matches(n) return self.pin==n end\n---@param a Account\nlocal function check(a) return a.pin==1 end\nreturn check",
    "---@class Account\n---@field private pin integer\nlocal Account={}\nfunction Account:matches(n) return self.pin==n end\n---@param a Account\nlocal function check(a) return a:matches(1) end\nreturn check",
  ],
  [
    "empty-block",
    "local ready=true\nif ready then end\nreturn ready",
    "local ready=true\nif ready then print('ready') end\nreturn ready",
  ],
  [
    "newfield-call",
    "local function id(s) return s end\nreturn {id\n('entry')}",
    "local function id(s) return s end\nreturn {id,\n('entry')}",
  ],
  [
    "newline-call",
    "print(1)\n('name'):sub(1,2)",
    "print(1);\n('name'):sub(1,2)",
  ],
  [
    "unnecessary-assert",
    "local function label() return assert('name') end\nreturn label()",
    "local function label() return 'name' end\nreturn label()",
  ],
  [
    "unreachable-code",
    "local function flag(v) if v then return 1 else return 2 end\nprint(v) end\nreturn flag",
    "local function flag(v) print(v)\nif v then return 1 else return 2 end end\nreturn flag",
  ],
  [
    "cast-local-type",
    "---@type boolean\nlocal enabled=true\nenabled={}\nreturn enabled",
    "---@type boolean\nlocal enabled=true\nenabled=false\nreturn enabled",
  ],
  [
    "inject-field",
    "---@class Box\n---@field size number\nlocal Box={}\n---@param box Box\nlocal function resize(box) box.sze=10 end\nreturn resize,Box",
    "---@class Box\n---@field size number\nlocal Box={}\n---@param box Box\nlocal function resize(box) box.size=10 end\nreturn resize,Box",
  ],
  [
    "undefined-env-child",
    "---@class Environment\n---@field counter integer\nlocal _ENV={counter=1}\nreturn unknownCounter",
    "---@class Environment\n---@field counter integer\nlocal _ENV={counter=1}\nreturn counter",
  ],
  [
    "different-requires",
    "local a=require('pkg.sample')\nlocal b=require('pkg/sample')\nreturn a,b",
    "local a=require('pkg.sample')\nlocal b=require('pkg.sample')\nreturn a,b",
  ],
];

export const luaOptInCases: [string, string, string][] = [
  [
    "global-element",
    "AuditCount = 1\nreturn AuditCount",
    "local audit_count = 1\nreturn audit_count",
  ],
  [
    "no-unknown",
    "local value = ReadPort()\nreturn value",
    "local function ReadPort() return 80 end\nlocal value = ReadPort()\nreturn value",
  ],
  [
    "incomplete-signature-doc",
    "---@param size integer\nlocal function area(size, height) return size * height end\nreturn area",
    "---@param size integer\n---@param height integer\n---@return integer\nlocal function area(size, height) return size * height end\nreturn area",
  ],
  [
    "missing-global-doc",
    "function Measure(size) return size end\nreturn Measure",
    "---@param size integer\n---@return integer\nfunction Measure(size) return size end\nreturn Measure",
  ],
  [
    "missing-local-export-doc",
    "local api={}\nlocal function measure(size) return size end\napi.measure=measure\nreturn api",
    "local api={}\n---@param size integer\n---@return integer\nlocal function measure(size) return size end\napi.measure=measure\nreturn api",
  ],
  [
    "await-in-sync",
    "---@async\nlocal function wait() coroutine.yield() end\nlocal function run() wait() end\nreturn run",
    "---@async\nlocal function wait() coroutine.yield() end\n---@async\nlocal function run() wait() end\nreturn run",
  ],
  [
    "not-yieldable",
    "---@async\nlocal function less(a,b) coroutine.yield(); return a<b end\nlocal nums={2,1}\ntable.sort(nums,less)\nreturn nums",
    "local function less(a,b) return a<b end\nlocal nums={2,1}\ntable.sort(nums,less)\nreturn nums",
  ],
  [
    "codestyle-check",
    "local port=80\nreturn port",
    "local port = 80\nreturn port",
  ],
  [
    "name-style-check",
    "local ServerPort = 80\nreturn ServerPort",
    "local server_port = 80\nreturn server_port",
  ],
  ["spell-check", "local recieve = 1\nreturn recieve", "local receive = 1\nreturn receive"],
];
