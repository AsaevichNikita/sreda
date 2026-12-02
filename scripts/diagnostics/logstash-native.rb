# Run only against the installed, pinned Logstash distribution and fixtures.
require "bootstrap/environment"
LogStash::Bundler.setup!(:without => [:build, :development])
require "bootstrap/patches/jar_dependencies"
require "logstash/runner"
require "logstash/compiler"
require "json"
require "set"

mode, input, output = ARGV
schema_cases = {}
schema = {}
types = {
  "input" => %w[stdin generator file beats tcp udp http exec syslog kafka heartbeat jdbc logstash pipeline],
  "filter" => %w[mutate grok date dissect json csv kv drop clone translate useragent dns fingerprint geoip urldecode ruby xml split aggregate cidr prune],
  "output" => %w[stdout file elasticsearch http kafka pipeline tcp udp s3 logstash csv],
  "codec" => %w[plain json line json_lines multiline rubydebug cef dots csv],
}
supported = %w[boolean number hash string]
report = {}
seen = Set.new
classes = {}
common = %w[enable_metric id ecs_compatibility type tags exclude_tags add_tag remove_tag add_field remove_field periodic_flush]

def json_scalar?(value)
  value.is_a?(String) || value.is_a?(Integer) || value == true || value == false
end

def profile_for(klass, supported)
  klass.get_config.each_with_object({}) do |(key, options), out|
    next unless key.is_a?(String) && key.match?(/\A[\w-]+\z/)
    if options[:obsolete]
      out[key] = {"type" => "other"}
      next
    end
    validator = options[:validate]
    choices = validator.is_a?(Array) && validator.any? && validator.all? { |item| json_scalar?(item) }
    type = choices ? "enum" : supported.include?(validator.to_s) ? validator.to_s : "other"
    required = options[:required] && (!options.key?(:default) || options[:default].nil? || options[:list] && options[:default] == [])
    out[key] = {"type" => type}
    out[key]["choices"] = validator if choices
    out[key]["list"] = true if options[:list]
    out[key]["required"] = true if required
  end
end

def proposed_value(option)
  case option["type"]
  when "enum" then option["choices"].first
  when "boolean" then "false"
  when "number" then 42
  when "hash" then {"field" => "value"}
  else "example"
  end
end

def fixture_kind(rule, field)
  field = "ssl_enabled" if %w[ssl_enable ssl_enabled].include?(field)
  rule + "/" + field
end

def native_valid?(klass, rule, field, value, others)
  case rule
  when "unknown"
    klass.validate_check_invalid_parameter_names(value.nil? ? others : others.merge(field => value))
  when "required"
    klass.validate_check_required_parameter_names(value.nil? ? others : others.merge(field => value))
  else
    settings = klass.get_config.fetch(field)
    klass.process_parameter_value(Marshal.load(Marshal.dump(value)), settings).first
  end
end

# Initialize localized Logstash validation messages without constructing or registering plugins.
ls = LogStash::Environment::LOGSTASH_HOME
I18n.load_path << File.join(ls, "logstash-core", "locales", "en.yml")

if mode == "catalog"
  types.each do |section, names|
    names.each do |name|
      id = "#{section}/#{name}"
      begin
        klass = LogStash::Plugin.lookup(section, name)
        next unless klass.respond_to?(:get_config) && klass.respond_to?(:process_parameter_value)
        klass.instance_variable_set(:@plugin_name, name)
        klass.instance_variable_set(:@plugin_type, section)
        raw = klass.get_config
        profile = profile_for(klass, supported)
        # Some plugins accept dynamically matched setting names.
        next unless raw.keys.all? { |key| key.is_a?(String) }
        schema[id] = profile
        base = profile.filter_map { |key, option| [key, proposed_value(option)] if option["required"] }.to_h
        profile.each do |field, option|
          next if field == "id" && option["type"] == "string"
          rule = option["type"]
          wanted = proposed_value(option)
          faulty, fix = case rule
          when "boolean" then ["flase", "false"]
          when "number" then ["not_a_number", nil]
          when "enum"
            strings = option["choices"].grep(String).filter { |value| value.match?(/\A[A-Za-z_][\w.-]*\z/) }
            wanted = strings.last if strings.any?
            ["#{wanted}x", strings.any? ? wanted : nil]
          when "string" then [%w[first second], nil]
          when "hash" then [%w[unpaired_key], nil]
          else [nil, nil]
          end
          # List options validate items individually. A scalar setting remains legal for them.
          faulty = nil if option["list"] && %w[string hash].include?(rule)
          if faulty
            key = fixture_kind(rule, field) + (rule == "enum" ? "/" + option["choices"].map(&:to_s).sort.join(",") : "")
            valid = native_valid?(klass, rule, field, wanted, {}) rescue false
            invalid = !native_valid?(klass, rule, field, faulty, {}) rescue false
            if valid && invalid && !seen.include?(key)
              schema_cases[[rule, id, field].join("/")] = {"bad" => faulty, "good" => wanted, "base" => base.reject { |k, _| k == field }, "fix" => fix, "cause" => key}
              seen.add(key)
            end
          end
          next unless option["required"]
          key = fixture_kind("required", field)
          other = base.reject { |k, _| k == field }
          if !seen.include?(key) && !native_valid?(klass, "required", field, nil, other) &&
             native_valid?(klass, "required", field, wanted, other)
            schema_cases[["required", id, field].join("/")] = {"good" => wanted, "base" => other, "cause" => key}
            seen.add(key)
          end
        end
        candidate = profile.keys.find { |field| field.length > 5 && !common.include?(field) && !profile[field]["required"] &&
          %w[string boolean number enum].include?(profile[field]["type"]) && !profile.key?(field + "x") }
        if candidate && !seen.include?("unknown/" + candidate) &&
           !native_valid?(klass, "unknown", candidate + "x", "example", base) &&
           native_valid?(klass, "unknown", candidate, "example", base)
          value = proposed_value(profile[candidate])
          schema_cases[["unknown", id, candidate + "x"].join("/")] = {
            "bad" => value, "good" => value, "base" => base, "fix" => candidate, "cause" => "unknown/" + candidate,
          }
          seen.add("unknown/" + candidate)
        end
      rescue StandardError, LoadError => error
        warn "#{id}: #{error.class}"
      end
    end
  end
  report = {"schema" => schema, "cases" => schema_cases}
else
  expected = JSON.parse(File.read(input))
  parser = LogStashCompilerLSCLGrammarParser.new
  expected.fetch("syntax").each do |test|
    bad = !parser.parse(test.fetch("before"))
    message = parser.failure_reason if bad
    good = !!parser.parse(test.fetch("after"))
    raise "Grammar disagreement for #{test.fetch('code')}: #{bad} #{good}" unless bad && good
    report[test.fetch("code")] = {"before" => test.fetch("before"), "after" => test.fetch("after"), "native" => message}
  end
  expected.fetch("cases").each do |test|
    rule, section, name, field = test.fetch("code").split("/")
    id = "#{section}/#{name}"
    klass = classes[id] ||= LogStash::Plugin.lookup(section, name)
    klass.instance_variable_set(:@plugin_name, name)
    klass.instance_variable_set(:@plugin_type, section)
    base = test.fetch("base")
    corrected = rule == "unknown" ? test.fetch("fix") : field
    bad = !native_valid?(klass, rule, field, test["bad"], base)
    good = native_valid?(klass, rule, corrected, test["good"], base)
    raise "Validation disagreement for #{test.fetch('code')}" unless bad && good
    raise "Invalid grammar for #{test.fetch('code')}" unless parser.parse(test.fetch("before")) && parser.parse(test.fetch("after"))
    report[test.fetch("code")] = {"before" => test.fetch("before"), "after" => test.fetch("after"), "native" => rule}
  end
end
File.write(output, JSON.pretty_generate(report) + "\n")
