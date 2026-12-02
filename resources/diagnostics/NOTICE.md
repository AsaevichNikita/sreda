# Происхождение справочников

Ограничения аргументов встроенных модулей Ansible сверены со спецификациями и документацией ansible-core 2.20.0. Примеры и пояснения составлены для Sreda. SHA-256 проверяемого wheel — `665f9e46401509f1f799b0fc624ce162127765885d61607c5e31a0f77652d7b6`. [Выпуск ansible-core](https://pypi.org/project/ansible-core/2.20.0/) · [Справочник модулей](https://docs.ansible.com/projects/ansible-core/2.20/collections/ansible/builtin/index.html).

Sreda извлекает идентификаторы и короткие фрагменты справки из перечисленных ниже редакций. Поля summary, reason и action сформированы из оригинальных материалов. Описания сокращены, разметка упрощена. Русские пояснения в редакторе написаны для Sreda. В каждом JSON указаны редакция и исходный репозиторий, у каждой записи есть адрес первоисточника.

| Материал | Редакция для этого снимка | Авторство и условия |
|---|---|---|
| Параметры Spring Boot, типы и краткие описания из META-INF/spring-configuration-metadata.json | 4.2.0 | Spring Boot, VMware и участники [spring-projects/spring-boot](https://github.com/spring-projects/spring-boot/tree/v4.2.0). [Apache 2.0](licenses/spring-boot.txt) · [уведомление правообладателя](licenses/spring-boot-NOTICE.txt) |
| Ошибки компилятора C#, анализаторы .NET, SDK и trimming | baf3a848bead7f554235be482a8ad6a30db122f5 | Microsoft и участники [dotnet/docs](https://github.com/dotnet/docs/tree/baf3a848bead7f554235be482a8ad6a30db122f5), [CC BY 4.0](licenses/roslyn.txt) |
| Коды NuGet и примеры сообщений | 30c0a128b39a56cdfc275e1101d65c166aadb4fe | .NET Foundation и участники [NuGet Docs](https://github.com/NuGet/docs.microsoft.com-nuget/tree/30c0a128b39a56cdfc275e1101d65c166aadb4fe/docs/reference/errors-and-warnings), [MIT](licenses/nuget.txt) |
| Правила Ruff | 0.17.6 | Charlie Marsh и участники [Ruff](https://github.com/astral-sh/ruff/tree/0.17.6), [MIT](licenses/ruff.txt) |
| Правила Pyright | a28cce4077d87b80bead12de809f79845e39c8ba | Microsoft и участники [Pyright](https://github.com/microsoft/pyright/tree/a28cce4077d87b80bead12de809f79845e39c8ba), [MIT](licenses/pyright.txt) |
| Ошибки валидации Pydantic | v2.14.4 | Авторы [Pydantic](https://github.com/pydantic/pydantic/tree/1642a816171707dd8c58da6fff8061a59348402c), [MIT](licenses/pydantic.txt) |
| Ошибки проверки типов Go | go1.27.4 | The Go Authors, [go](https://github.com/golang/go/tree/go1.27.4), [BSD](licenses/go-types.txt) |
| Диагностики Clang и описания clang-tidy | llvmorg-23.1.6 | Авторы [LLVM](https://github.com/llvm/llvm-project/tree/5b10d2d74929eae78912771222c9855af97496f4), [Apache 2.0 с исключениями LLVM](licenses/clang.txt) |
| Настройки диагностик LuaLS | 3.19.2 | Авторы [Lua Language Server](https://github.com/LuaLS/lua-language-server/tree/3.19.2), [MIT](licenses/luals.txt) |
| Политики CMake | 4.5 | Kitware и участники [CMake](https://gitlab.kitware.com/cmake/cmake), [лицензия](licenses/cmake.txt) |
| Таблица числовых идентификаторов JDT | 3.47.0.v20261110-0558 | Собрана по публичным константам [IProblem](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html) установленного Eclipse JDT. Содержит идентификаторы и адреса разделов |
| Указатель ShellCheck | e417fe7548aed458e854d994cc65d5c6c5c68bf8 | Идентификаторы и ссылки на [ShellCheck Wiki](https://www.shellcheck.net/wiki/) |
| Коды ASP.NET Core, Blazor и MVC для .NET 10, краткие названия правил и причины | 0625923a82ca26d323ebe117f1503901b300a4f2 | Microsoft и участники [AspNetCore.Docs](https://github.com/dotnet/AspNetCore.Docs/tree/0625923a82ca26d323ebe117f1503901b300a4f2/aspnetcore/diagnostics), [CC BY 4.0](licenses/aspnet-analyzers.txt). Пояснения Sreda написаны отдельно. |

Ссылки на обсуждения Stack Overflow добавлены к отдельным правилам после сопоставления с официальной документацией. В пакет входят собственные инструкции Sreda и ссылки на обсуждения.

## Воспроизведение

Аудит видимых правил Python использует разделы Example из `ruff rule --all --output-format json` установленной версии. Сперва запустите `node --import tsx scripts/diagnostics/check-ruff.ts`, затем `node --import tsx scripts/diagnostics/check-ruff-editor.ts`. Вторая команда передаёт примеры в языковой сервис как несохранённые изменения и проверяет ответ Ruff для той же версии документа. Классификация правок опубликована в [руководстве Ruff](https://docs.astral.sh/ruff/linter/#fix-safety).

Пояснения к синтаксическим сообщениям Go сопоставлены со [спецификацией](https://go.dev/ref/spec), [парсером](https://github.com/golang/go/blob/go1.27.4/src/go/parser/parser.go) и [сканером](https://github.com/golang/go/blob/go1.27.4/src/go/scanner/scanner.go) Go 1.27.4. Команда `node --import tsx scripts/diagnostics/check-gofmt.ts` проверяет ошибки и исправленные программы через gofmt, gopls и Go. Для разбора запятой и положения скобок справка содержит ссылки на воспроизведённые случаи из Stack Overflow.

Справочник clang-format 23.1.6 использует имена, типы и описания параметров из [руководства LLVM этой редакции](https://github.com/llvm/llvm-project/blob/5b10d2d74929eae78912771222c9855af97496f4/clang/docs/ClangFormatStyleOptions.rst). Значения стиля LLVM берутся из вывода установленного форматтера. [Лицензия LLVM](licenses/clang.txt)

```sh
python scripts/diagnostics/build.py clang-format
node --import tsx scripts/diagnostics/check-clang-format-options.ts
```

Снимок настроек Spring Boot сопоставляет метаданные модулей из Maven с именованными разделами [официального справочника](https://docs.spring.io/spring-boot/appendix/application-properties/index.html). Версия, список артефактов и SHA-256 находятся в spring-boot.json. Для повторной генерации сохраните HTML этой версии руководства в .sreda/diagnostic-sources/spring-boot-4.2-properties.html, затем выполните команды ниже. Скрипты используют временные проекты и общий тестовый кэш Maven внутри .sreda. В команду Python подставьте выведенный путь к classpath.txt.

```sh
node --import tsx --input-type=module -e "import {springRuntime} from './scripts/diagnostics/spring-runtime.ts'; const r=await springRuntime(true); console.log(r.root+'/probe/classpath.txt')"
python scripts/diagnostics/spring-properties.py <classpath.txt> .sreda/diagnostic-sources/spring-boot-4.2-properties.html
node --import tsx scripts/diagnostics/check-spring-properties.ts
```

Правила Jenkins сверяются с идентификаторами сообщений плагина Pipeline Model Definition и примерами из его ValidatorTest. Для воспроизведения поместите репозиторий в .sreda/diagnostic-sources/jenkins и выберите ревизию 6e7193cec599b402ee79ee9afc5b8a417eb43967. [Исходники валидатора, MIT](https://github.com/jenkinsci/pipeline-model-definition-plugin/tree/6e7193cec599b402ee79ee9afc5b8a417eb43967/pipeline-model-definition/src) · [Парсер Groovy](../parsers/NOTICE.md)

Генератор использует дистрибутивы из `.tools` и исходные репозитории из `.sreda/diagnostic-sources`. Для LLVM нужны `clang/include/clang/Basic/Diagnostic*.td`, `clang-tools-extra/docs/clang-tidy/checks` и `llvm/LICENSE.TXT`. Для dotnet/docs нужны разделы compiler-messages, quality-rules, style-rules, sdk-errors и trim-warnings. Для Pyright нужен docs/configuration.md, для Pydantic — docs/errors. Указатель ShellCheck строится по именам страниц SCxxxx.md в git-репозитории wiki. Редакции перечислены в таблице.

Для проверок C и C++ нужны файлы `.c` и `.cpp` из `clang-tools-extra/test/clang-tidy/checkers/*/`, `clang/test/FixIt/` и `clang/test/Parser/` той же ревизии LLVM. Скрипты из [отчёта](../../docs/diagnostic-coverage.ru.md) проверяют примеры во временных проектах через Clang и языковой сервер Sreda. Для встроенных исправлений скрипт запрашивает действие редактора, применяет его к копии исходника и проверяет результат компилятором. В отчёт прогона записываются версия, контрольные суммы, сработавшие правила и пропущенные примеры.

Для C# дополнительно нужен раздел `docs/csharp/misc` той же ревизии dotnet/docs. Прогон Roslyn компилирует собственные пары и примеры из обеих частей справочника Microsoft, для которых авторы указали строку замены. Успешная повторная компиляция и совпадение кода диагностики проверяются отдельно.

Названия локальных копий — dotnet-docs, llvm, pyright, pydantic и shellcheck-wiki. Для прогона примеров Pydantic установите pydantic==2.14.4 и его зависимости в .sreda/diagnostic-sources/pydantic-distribution с помощью pip install --target, используя интерпретатор из .tools/python-tools.

Для двух версионных проверок Pydantic задайте пути к дополнительным CPython 3.11.18 и 3.15.2 в `SREDA_AUDIT_PY3_11_18` и `SREDA_AUDIT_PY3_15_2`. Каждым интерпретатором установите ту же версию Pydantic в каталог `pydantic-distribution-3.11.18` или `pydantic-distribution-3.15.2` рядом с основным. Скрипт также обнаруживает интерпретаторы, установленные uv в `.sreda/diagnostic-sources/python-runtimes`. При отсутствии интерпретатора или пакетов соответствующий случай попадает в список пропусков.

Для проверки Uvicorn используйте Python из `.tools/python-tools` и команду `-m pip install --target .sreda/diagnostic-sources/uvicorn-distribution uvicorn==0.54.0`. Для FastAPI установите тем же способом `fastapi==0.165.0 pydantic==2.14.4 uvicorn==0.54.0` в соседний каталог `fastapi-distribution`. Примеры запускают HTTP-сервер на локальном адресе с портом, который выбирает ОС. [Настройки Uvicorn](https://uvicorn.dev/settings/) · [Спецификация ASGI](https://asgi.readthedocs.io/en/stable/specs/www.html#http) · [Маршрутизация FastAPI](https://fastapi.tiangolo.com/tutorial/bigger-applications/)

```sh
python scripts/diagnostics/build.py microsoft ruff go cmake llvm jdt lua pyright shellcheck pydantic
```
Материалы справочника MSBuild адаптированы из документации Microsoft и её участников, снимок c81086bff81a1eab53b5dcb8cb48d076a225cd06. [Исходные страницы](https://github.com/MicrosoftDocs/visualstudio-docs/tree/c81086bff81a1eab53b5dcb8cb48d076a225cd06/docs/msbuild/errors) · [Лицензия](licenses/msbuild.txt)

