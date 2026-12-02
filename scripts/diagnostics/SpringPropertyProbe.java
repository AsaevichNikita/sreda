import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.Objects;
import org.springframework.beans.BeanWrapperImpl;
import org.springframework.boot.*;
import org.springframework.boot.context.properties.*;
import org.springframework.boot.convert.ApplicationConversionService;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.support.GenericApplicationContext;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties
public class SpringPropertyProbe {
    static String value(Class<?> type) {
        if (type.equals(Boolean.class)) return "true";
        if (Number.class.isAssignableFrom(type)) return "2";
        if (type.getName().equals("java.time.Duration")) return "2s";
        if (type.equals(java.time.Period.class)) return "P2D";
        if (type.equals(java.net.URI.class) || type.equals(java.net.URL.class)) return "http://127.0.0.1/";
        if (type.equals(java.net.InetAddress.class)) return "127.0.0.1";
        if (type.equals(java.util.UUID.class)) return "00000000-0000-0000-0000-000000000001";
        if (type.getName().equals("org.springframework.util.unit.DataSize")) return "2MB";
        if (type.getName().equals("java.nio.charset.Charset")) return "UTF-8";
        if (type.isEnum() && type.getEnumConstants().length > 0)
            return ((Enum<?>) type.getEnumConstants()[0]).name();
        return null;
    }
    static String beanPath(String key) {
        var result = new StringBuilder();
        boolean upper = false;
        for (char c : key.toCharArray()) {
            if (c == '-') upper = true;
            else { result.append(upper ? Character.toUpperCase(c) : c); upper = false; }
        }
        return result.toString();
    }
    static void run(Path root, String[] fields) throws Exception {
        String key = fields[0], prefix = fields[1];
        Class<?> owner = Class.forName(fields[2]);
        var settings = owner.getAnnotation(ConfigurationProperties.class);
        if (settings == null || !(settings.prefix().equals(prefix) || settings.value().equals(prefix))) return;
        Class<?> target = Class.forName(fields[3]);
        String good = value(target);
        if (good == null) return;
        Path file = root.resolve(key).resolve("application.properties");
        Files.createDirectories(file.getParent());
        for (String mode : new String[]{"bad","good","default"}) {
            boolean corrected = !mode.equals("bad");
            if (mode.equals("default") && (fields.length<5 || fields[4].equals(good))) continue;
            String invalid = target.equals(java.net.URI.class) || target.equals(java.net.URL.class) ? "http://[" :
                target.equals(java.net.InetAddress.class) ? "[invalid" : "sreda!invalid";
            String setting = mode.equals("default") ? fields[4] : corrected ? good : invalid;
            Files.writeString(file, key + "=" + setting + "\n", StandardCharsets.UTF_8);
            System.out.println("@SREDA_BEGIN\t" + key + "\t" + mode + "\t" + setting);
            var app = new SpringApplication(SpringPropertyProbe.class);
            app.setWebApplicationType(WebApplicationType.NONE);
            app.setBannerMode(Banner.Mode.OFF);
            app.setRegisterShutdownHook(false);
            app.setLogStartupInfo(false);
            app.addInitializers(context -> ((GenericApplicationContext)context).registerBean(owner));
            String status = "unverified";
            try (var context = app.run("--spring.config.location=" + file.toUri().toASCIIString())) {
                Object actual = new BeanWrapperImpl(context.getBean(owner))
                    .getPropertyValue(beanPath(key.substring(prefix.length()+1)));
                Object expected = ApplicationConversionService.getSharedInstance().convert(corrected ? setting : good,target);
                boolean equal = actual instanceof java.net.URL url && expected instanceof java.net.URL wanted
                    ? url.toExternalForm().equals(wanted.toExternalForm()) : Objects.equals(actual, expected);
                status = corrected && equal ? "bound" : "started";
            } catch (RuntimeException failure) {
                status = "failed";
            }
            System.out.println("@SREDA_END\t" + key + "\t" + mode + "\t" + status);
        }
    }
    public static void main(String[] args) throws Exception {
        Path root = Path.of(args[1]);
        for (String line : Files.readAllLines(Path.of(args[0]),StandardCharsets.UTF_8)) {
            String[] fields = line.split("\t");
            try { run(root, fields); }
            catch (ClassNotFoundException | LinkageError unavailable) {
                System.out.println("@SREDA_SKIP\t" + fields[0] + "\t" + unavailable.getClass().getSimpleName());
            }
        }
    }
}
