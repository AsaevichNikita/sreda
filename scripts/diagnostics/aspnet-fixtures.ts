// Minimal independent Web SDK projects. "body" runs in top-level Program.cs.
// The templates below preserve a complete source file for each phase of the build.
export interface AspnetCase {
  code: string;
  before: string;
  after: string;
  file?: string;
  program?: string;
}
const imports =
  [
    "using Microsoft.AspNetCore.Authorization;",
    "using Microsoft.AspNetCore.Components;",
    "using Microsoft.AspNetCore.Components.Rendering;",
    "using Microsoft.AspNetCore.Mvc;",
    "using Microsoft.AspNetCore.Mvc.RazorPages;",
    "using Route = Microsoft.AspNetCore.Mvc.RouteAttribute;",
    "using Microsoft.AspNetCore.Http;",
    "using Microsoft.Extensions.Primitives;",
    "using System.Net;",
    "using System.Reflection;",
  ].join("\n") + "\n";
const builder = "var builder = WebApplication.CreateBuilder(args);\n";
const app = "var app = builder.Build();\n";
const main = builder + app + 'app.MapGet("/", () => "ready");\napp.Run();\n';
const cases: AspnetCase[] = [];
function body(
  code: string,
  bad: string,
  good: string,
  phase: "builder" | "app" = "app",
) {
  const program = (s: string) =>
    imports +
    builder +
    (phase === "builder" ? s + "\n" + app : app + s + "\n") +
    "app.Run();\n";
  cases.push({ code, before: program(bad), after: program(good) });
}
function type(code: string, bad: string, good: string) {
  cases.push({
    code,
    file: "Example.cs",
    program: main,
    before: imports + bad + "\n",
    after: imports + good + "\n",
  });
}
body(
  "ASP0000",
  "builder.Services.BuildServiceProvider();\nbuilder.Services.AddSingleton<TimeProvider>(TimeProvider.System);",
  "builder.Services.AddSingleton<TimeProvider>(TimeProvider.System);",
  "builder",
);
body(
  "ASP0001",
  "app.UseAuthorization();\napp.UseRouting();\napp.UseEndpoints(e => e.MapControllers());",
  "app.UseRouting();\napp.UseAuthorization();\napp.MapControllers();",
);
body(
  "ASP0003",
  'app.MapGet("/{id}", ([Bind] int id) => id);',
  'app.MapGet("/{id}", ([FromRoute] int id) => id);',
);
body(
  "ASP0004",
  'app.MapGet("/item", () => new JsonResult(3));',
  'app.MapGet("/item", () => Results.Json(3));',
);
body(
  "ASP0005",
  'app.MapGet("/item", () => GetItem());\n[Produces("application/json")] static int GetItem() => 1;',
  'app.MapGet("/item", GetItem);\n[Produces("application/json")] static int GetItem() => 1;',
);
type(
  "ASP0006",
  'public class Example : ComponentBase { protected override void BuildRenderTree(RenderTreeBuilder b) { int n=0; b.OpenElement(n++, "div"); b.CloseElement(); } }',
  'public class Example : ComponentBase { protected override void BuildRenderTree(RenderTreeBuilder b) { b.OpenElement(0, "div"); b.CloseElement(); } }',
);
body(
  "ASP0007",
  'app.MapGet("/items/{id?}", (int id) => id.ToString());',
  'app.MapGet("/items/{id?}", (int? id) => id?.ToString() ?? "all");',
);
body(
  "ASP0008",
  'builder.Host.ConfigureWebHost(web => web.UseUrls("http://127.0.0.1:0"));',
  'builder.WebHost.UseUrls("http://127.0.0.1:0");',
  "builder",
);
cases.push({
  code: "ASP0009",
  before:
    imports +
    builder +
    'builder.WebHost.Configure(p => p.Run(c => c.Response.WriteAsync("ready")));\n' +
    app +
    "app.Run();\n",
  after:
    imports +
    builder +
    app +
    'app.Run(c => c.Response.WriteAsync("ready"));\napp.Run();\n',
});
cases.push({
  code: "ASP0010",
  before:
    imports +
    builder +
    "builder.WebHost.UseStartup<MyStartup>();\n" +
    app +
    "app.Run();\npublic class MyStartup { public void Configure(IApplicationBuilder p) {} }\n",
  after: imports + builder + app + "app.Run();\n",
});
body(
  "ASP0011",
  "builder.Host.ConfigureLogging(logging => logging.AddConsole());",
  "builder.Logging.AddConsole();",
  "builder",
);
body(
  "ASP0012",
  "builder.Host.ConfigureServices(services => services.AddMemoryCache());",
  "builder.Services.AddMemoryCache();",
  "builder",
);
body(
  "ASP0013",
  'builder.Host.ConfigureAppConfiguration(config => config.AddJsonFile("extra.json", optional:true));',
  'builder.Configuration.AddJsonFile("extra.json", optional:true);',
  "builder",
);
body(
  "ASP0014",
  'app.UseEndpoints(endpoints => endpoints.MapGet("/item", () => "ok"));',
  'app.MapGet("/item", () => "ok");',
);
body(
  "ASP0015",
  'app.MapGet("/item", (HttpContext ctx) => ctx.Request.Headers["Content-Type"].ToString());',
  'app.MapGet("/item", (HttpContext ctx) => ctx.Request.Headers.ContentType.ToString());',
);
body(
  "ASP0016",
  'app.Run((HttpContext ctx) => Task.FromResult("ok"));',
  'app.Run((HttpContext ctx) => ctx.Response.WriteAsync("ok"));',
);
body(
  "ASP0017",
  'app.MapGet("/item/{id", (string id) => id);',
  'app.MapGet("/item/{id}", (string id) => id);',
);
body(
  "ASP0018",
  'app.MapGet("/item/{id}", () => "value");',
  'app.MapGet("/item/{id}", (string id) => id);',
);
const header =
  'var ctx = new DefaultHttpContext();\nctx.Response.Headers["X-Example"] = "existing";\n';
body(
  "ASP0019",
  header +
    'ctx.Response.Headers.Add("X-Example", "new"); // сохранить комментарий',
  header +
    'global::Microsoft.AspNetCore.Http.HeaderDictionaryExtensions.Append(ctx.Response.Headers, "X-Example", "new"); // сохранить комментарий',
);
cases.push({
  code: "ASP0020",
  before:
    imports +
    builder +
    app +
    'app.MapGet("/{id}", (Item id) => id.Id);\napp.Run();\nrecord Item(int Id);\n',
  after:
    imports +
    builder +
    app +
    'app.MapGet("/{id}", (Item id) => id.Id);\napp.Run();\nrecord Item(int Id) { public static bool TryParse(string? s, out Item item) { var ok = int.TryParse(s,out var id); item=new(id); return ok; } }\n',
});
const bind =
  imports +
  builder +
  app +
  'app.MapGet("/item", (Item item) => item.Id);\napp.Run();\nrecord Item(int Id) { public static ';
cases.push({
  code: "ASP0021",
  before:
    bind +
    "Task<Item> BindAsync(HttpContext ctx, ParameterInfo info) => Task.FromResult(new Item(1)); }\n",
  after:
    bind +
    "ValueTask<Item> BindAsync(HttpContext ctx, ParameterInfo info) => ValueTask.FromResult(new Item(1)); }\n",
});
body(
  "ASP0022",
  'app.MapGet("/items/{id}", (string id) => id);\napp.MapGet("/items/{name}", (string name) => name);',
  'app.MapGet("/items/{id:int}", (int id) => id);\napp.MapGet("/items/{name:alpha}", (string name) => name);',
);
type(
  "ASP0023",
  '[ApiController, Route("item")] public class ItemsController : ControllerBase { [HttpGet("{id}")] public string A(string id) => id; [HttpGet("{name}")] public string B(string name) => name; }',
  '[ApiController, Route("item")] public class ItemsController : ControllerBase { [HttpGet("{id:int}")] public int A(int id) => id; [HttpGet("{name:alpha}")] public string B(string name) => name; }',
);
cases.push({
  code: "ASP0024",
  before:
    imports +
    builder +
    app +
    'app.MapPost("/save", ([FromBody] Item a, [FromBody] Item b) => a.Id+b.Id);\napp.Run();\nrecord Item(int Id);\n',
  after:
    imports +
    builder +
    app +
    'app.MapPost("/save", ([FromBody] Pair pair) => pair.A.Id+pair.B.Id);\napp.Run();\nrecord Item(int Id);\nrecord Pair(Item A, Item B);\n',
});
body(
  "ASP0025",
  'builder.Services.AddAuthorization(options => options.AddPolicy("view", p => p.RequireClaim("read")));',
  'builder.Services.AddAuthorizationBuilder().AddPolicy("view", p => p.RequireClaim("read"));',
  "builder",
);
type(
  "ASP0026",
  '[AllowAnonymous] public class ItemsController : ControllerBase { [Authorize, HttpGet("/items")] public int Read() => 1; }',
  'public class ItemsController : ControllerBase { [Authorize, HttpGet("/items")] public int Read() => 1; }',
);
cases.push({
  code: "ASP0027",
  before: main + "public partial class Program { }\n",
  after: main,
});
body(
  "ASP0028",
  "builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Any, 5000));",
  "builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.IPv6Any, 5000));",
  "builder",
);
const component = (member: string) =>
  "public class Example : ComponentBase {\n" + member + "\n}";
type(
  "BL0001",
  component("[Parameter] public int Item { get; private set; }"),
  component("[Parameter] public int Item { get; set; }"),
);
type(
  "BL0002",
  component(
    "[Parameter(CaptureUnmatchedValues=true)] public Dictionary<string,object>? Other {get;set;}\n[Parameter(CaptureUnmatchedValues=true)] public Dictionary<string,object>? More {get;set;}",
  ),
  component(
    "[Parameter(CaptureUnmatchedValues=true)] public Dictionary<string,object>? Other {get;set;}\n[Parameter] public Dictionary<string,object>? More {get;set;}",
  ),
);
type(
  "BL0003",
  component(
    "[Parameter(CaptureUnmatchedValues=true)] public Dictionary<string,string>? Extra {get;set;}",
  ),
  component(
    "[Parameter(CaptureUnmatchedValues=true)] public Dictionary<string,object>? Extra {get;set;}",
  ),
);
type(
  "BL0004",
  component("[Parameter] private int Item {get;set;}"),
  component("[Parameter] public int Item {get;set;}"),
);
const parameterComponent =
  component("[Parameter] public int Item {get;set;}") + "\n";
type(
  "BL0005",
  parameterComponent +
    "public class Host { public void Set(Example child) { child.Item=1; } }",
  parameterComponent +
    'public class Host { public void Render(RenderTreeBuilder b) { b.OpenComponent<Example>(0); b.AddComponentParameter(1,"Item",1); b.CloseComponent(); } }',
);
type(
  "BL0006",
  component(
    "public int Count(Microsoft.AspNetCore.Components.RenderTree.RenderTreeFrame frame) => frame.Sequence;",
  ),
  component(
    "protected override void BuildRenderTree(RenderTreeBuilder b) { b.AddContent(0, 1); }",
  ),
);
type(
  "BL0007",
  component(
    "private int value;\n[Parameter] public int Item { get=>value; set=>this.value=Math.Abs(value); }",
  ),
  component(
    "[Parameter] public int Item { get;set; }\nprivate int value;\nprotected override void OnParametersSet() { value=Math.Abs(Item); }",
  ),
);
type(
  "BL0008",
  component(
    "[SupplyParameterFromForm] public Item? Input {get;set;} = new();\npublic class Item {}",
  ),
  component(
    "[SupplyParameterFromForm] public Item? Input {get;set;}\nprotected override void OnInitialized() => Input ??= new();\npublic class Item {}",
  ),
);
const pageModel = (decorator: string, handler: string) =>
  decorator + "public class ItemsModel : PageModel {\n" + handler + "\n}";
type(
  "MVC1001",
  pageModel(
    "",
    "[ServiceFilter(typeof(object))] public IActionResult OnGet() => Page();",
  ),
  pageModel(
    "[ServiceFilter(typeof(object))] ",
    "public IActionResult OnGet() => Page();",
  ),
);
type(
  "MVC1002",
  pageModel("", '[HttpGet("/items")] public IActionResult OnGet() => Page();'),
  pageModel("", "public IActionResult OnGet() => Page();"),
);
type(
  "MVC1003",
  pageModel('[Route("/items")] ', "public IActionResult OnGet() => Page();"),
  pageModel("", "public IActionResult OnGet() => Page();"),
);
const controller = (parameter: string) =>
  "public class ItemsController : Controller { public IActionResult Search(SearchModel " +
  parameter +
  ") => Ok(" +
  parameter +
  ".Search); }\npublic class SearchModel { public string? Search {get;set;} }";
type("MVC1004", controller("search"), controller("input"));
body(
  "MVC1005",
  "app.UseMvc();",
  'app.MapControllerRoute("default", "{controller}/{action}");',
);
cases.push({
  code: "MVC1000",
  file: "Views/Home/Index.cshtml",
  program: main,
  before: '@Html.Partial("_Row")\n',
  after: '@await Html.PartialAsync("_Row")\n',
});
cases.push({
  code: "MVC1006",
  file: "Views/Home/Index.cshtml",
  program: main,
  before:
    '@addTagHelper *, Microsoft.AspNetCore.Mvc.TagHelpers\n@{ async void Link() { <a asp-controller="Home">Home</a> } Link(); }\n',
  after:
    '@addTagHelper *, Microsoft.AspNetCore.Mvc.TagHelpers\n@{ async Task Link() { <a asp-controller="Home">Home</a> } await Link(); }\n',
});
export { cases as aspnetFixtures };
