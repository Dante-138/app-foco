package io.github.dante138.foco;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * Devolve o carimbo do build que veio dentro do APK (o build-info.js gravado por
 * tools/carimbar-build.mjs), mesmo quando a página em uso é um pacote baixado pela internet.
 * O atualizador (www/js/atualizador.js) compara com ele: o plugin de atualização só descarta os
 * pacotes baixados quando o versionCode muda, e um APK de teste instalado por cima tem o mesmo.
 */
@CapacitorPlugin(name = "Carimbo")
public class CarimboPlugin extends Plugin {

    private static final String ARQUIVO = "public/js/build-info.js";

    @PluginMethod
    public void doApk(PluginCall call) {
        try (InputStream entrada = getContext().getAssets().open(ARQUIVO)) {
            ByteArrayOutputStream saida = new ByteArrayOutputStream();
            byte[] bloco = new byte[4096];
            int lidos;
            while ((lidos = entrada.read(bloco)) != -1) saida.write(bloco, 0, lidos);
            JSObject resposta = new JSObject();
            resposta.put("texto", new String(saida.toByteArray(), StandardCharsets.UTF_8));
            call.resolve(resposta);
        } catch (IOException erro) {
            call.reject("Sem o carimbo do APK: " + erro.getMessage());
        }
    }
}
