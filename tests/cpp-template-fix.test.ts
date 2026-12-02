import assert from "node:assert/strict";
import test from "node:test";
import { cppTemplateFix, spaceConceptPlaceholder } from "../src/main/cpp-template-fix";
import { diagnosticExample } from "../src/shared/diagnostic-example";

const uri = "file:///src/file.cpp";
function issue(line: string, token: string, code: string) {
  const index = line.lastIndexOf(token);
  return { source: "clang", code, message: "", range: {
    start: { line: 0, character: index }, end: { line: 0, character: index + token.length },
  } };
}

test("template repairs preserve comments, compound operators and nonempty guide bodies", () => {
  for (const [line, token, code] of [
    ["template<class T = /* choices */ int> struct A;", "int", "template_param_default_arg_redefinition"],
    ["template<class T = int*> struct A;", "int", "default_arg_in_partial_spec"],
    ["template<class... T> int f(T... t){ return (1 && ... * t); }","*","fold_operator_mismatch"],
    ["Box(int) -> Box<int> { /* deliberate */ }","Box","deduction_guide_defines_function"],
    ["int g() requires true && (sizeof(int)>2) {return 1;}","true","constrained_non_templated_function"],
    ["#define ATTR template<class T> ~A()","~","destructor_template"],
  ]) assert.equal(cppTemplateFix(uri,[line],issue(line,token,code)),undefined);
});

test("placeholder spacing applies only to an insertion next to this diagnosed concept", () => {
  const line = "Printable число = 7;";
  const d = issue(line,"Printable","placeholder_expected_auto_or_decltype_auto");
  const position = { line: 0, character: line.indexOf("число") };
  const edit = { newText: "auto", range: { start: position, end: position } };
  const action = { title: "insert 'auto'", edit: { changes: { [uri]: [edit] } } };
  assert.equal(spaceConceptPlaceholder(action,uri,[line],[d]).sredaPreview,"Printable auto число = 7;");
  assert.equal(spaceConceptPlaceholder(action,uri,[line],[]),action);
  assert.equal(spaceConceptPlaceholder(action,uri,["Printable!число = 7;"],[d]),action);
  assert.equal(spaceConceptPlaceholder(action,"file:///src/other.cpp",[line],[d]),action);
  assert.equal(action.edit.changes[uri][0].newText,"auto");
});

test("ordinary assertions, unknown names and overload errors do not get template advice", () => {
  for (const [code, message, content] of [
    ["static_assert_failed", "Static assertion failed", "static_assert(false);"],
    ["ovl_no_viable_function_in_call","No matching function for call","void f(int); void g(){ f(); }"],
    ["unknown_typename","Unknown type name 'Missing'","Missing value;"],
    ["expected_unqualified_id","Expected unqualified-id","}"],
  ]) {
    const reference = { provider: "clang", code, summary:"", url:"" };
    assert.equal(diagnosticExample({ reference, message, content, line:1 },"ru"),undefined);
  }
});
