/* Configuração do Firebase para sincronizar o progresso entre dispositivos.
   Enquanto estiver null, o site funciona só com armazenamento local e o botão de conta fica oculto.
   Para ativar, siga o passo a passo em SINCRONIZACAO.md e cole aqui o objeto firebaseConfig do seu projeto.
   Esses valores são públicos por desenho; quem protege os dados são as regras do Firestore e o login. */
window.FIREBASE_CONFIG = null;
/* Exemplo do formato:
window.FIREBASE_CONFIG = {
  apiKey: "...",
  authDomain: "SEU-PROJETO.firebaseapp.com",
  projectId: "SEU-PROJETO",
  appId: "..."
};
*/
