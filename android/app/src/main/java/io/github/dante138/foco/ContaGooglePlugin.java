package io.github.dante138.foco;

import android.app.Activity;
import android.app.PendingIntent;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

/**
 * Autorização do Google para a sincronia pelo Drive (www/js/sincronia-drive.js). Pede só o escopo
 * da pasta oculta do app (drive.appdata) pela API de autorização do Google Play Services e devolve
 * o token de acesso. Não há ID de cliente no código: o Google reconhece o app pelo pacote e pela
 * SHA-1 da chave de assinatura (cliente Android cadastrado no projeto do Google Cloud).
 * O token não é guardado aqui: cada chamada pede um novo ao Google Play Services. Ao sair, a página
 * chama limparToken, que tira o token do cache local do Google Play Services (a autorização da
 * conta continua concedida).
 */
@CapacitorPlugin(name = "ContaGoogle")
public class ContaGooglePlugin extends Plugin {

    private static final String ESCOPO = "https://www.googleapis.com/auth/drive.appdata";

    private ActivityResultLauncher<IntentSenderRequest> telaDoGoogle;
    private PluginCall chamadaNaTela;

    @Override
    public void load() {
        // Precisa ser registrado antes de a atividade iniciar: o plugin carrega no onCreate.
        telaDoGoogle = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            this::aoVoltarDaTela
        );
    }

    /** Abre a tela do Google se precisar e devolve { token }. */
    @PluginMethod
    public void autorizar(PluginCall call) {
        pedir(call, true);
    }

    /** Silencioso: devolve { token } ou falha se a pessoa ainda não autorizou. */
    @PluginMethod
    public void token(PluginCall call) {
        pedir(call, false);
    }

    /**
     * Silencioso: tira o token de acesso do cache local do Google Play Services. Sem autorização
     * ou sem token não há o que limpar e a chamada termina sem erro.
     */
    @PluginMethod
    public void limparToken(PluginCall call) {
        AuthorizationClient cliente = Identity.getAuthorizationClient(getActivity());
        cliente
            .authorize(pedidoDoEscopo())
            .addOnSuccessListener(resultado -> {
                String token = resultado.hasResolution() ? null : resultado.getAccessToken();
                if (token == null) {
                    call.resolve();
                    return;
                }
                cliente
                    .clearToken(ClearTokenRequest.builder().setToken(token).build())
                    .addOnSuccessListener(nada -> call.resolve())
                    .addOnFailureListener(erro -> call.reject("Falha ao limpar o token", erro));
            })
            .addOnFailureListener(erro -> call.reject("Falha ao limpar o token", erro));
    }

    private AuthorizationRequest pedidoDoEscopo() {
        return AuthorizationRequest.builder()
            .setRequestedScopes(Collections.singletonList(new Scope(ESCOPO)))
            .build();
    }

    private void pedir(PluginCall call, boolean podeAbrirTela) {
        Identity.getAuthorizationClient(getActivity())
            .authorize(pedidoDoEscopo())
            .addOnSuccessListener(resultado -> {
                if (!resultado.hasResolution()) {
                    entregar(call, resultado);
                    return;
                }
                PendingIntent tela = resultado.getPendingIntent();
                if (!podeAbrirTela || tela == null) {
                    call.reject("Autorização pendente");
                    return;
                }
                if (chamadaNaTela != null) {
                    call.reject("Já há uma autorização aberta");
                    return;
                }
                chamadaNaTela = call;
                telaDoGoogle.launch(new IntentSenderRequest.Builder(tela.getIntentSender()).build());
            })
            .addOnFailureListener(erro -> call.reject("Falha na autorização", erro));
    }

    private void aoVoltarDaTela(ActivityResult retorno) {
        PluginCall call = chamadaNaTela;
        chamadaNaTela = null;
        if (call == null) return;
        if (retorno.getResultCode() != Activity.RESULT_OK) {
            call.reject("Autorização cancelada");
            return;
        }
        try {
            entregar(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(retorno.getData()));
        } catch (Exception erro) {
            call.reject("Falha na autorização", erro);
        }
    }

    private void entregar(PluginCall call, AuthorizationResult resultado) {
        String token = resultado.getAccessToken();
        if (token == null) {
            call.reject("Sem token de acesso");
            return;
        }
        JSObject resposta = new JSObject();
        resposta.put("token", token);
        call.resolve(resposta);
    }
}
