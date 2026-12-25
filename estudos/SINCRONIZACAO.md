# Sincronizar o progresso entre dispositivos (Firebase)

Por padrão a plataforma salva o progresso só no navegador. Este passo a passo liga o login por e-mail e senha e guarda o progresso no Firestore, para abrir de qualquer dispositivo. As senhas ficam no serviço Firebase Authentication; o site nunca as guarda.

## 1. Criar o projeto
1. Entre em https://console.firebase.google.com com sua conta Google e clique em Adicionar projeto.
2. Dê um nome (por exemplo, estudos-vitor). Google Analytics pode ficar desativado.

## 2. Ativar o login por e-mail e senha
1. Menu Build, Authentication, Começar.
2. Aba Sign-in method, escolha E-mail/senha, ative a primeira opção e salve.
3. Aba Settings, Authorized domains: confirme que `vitorivoalves.github.io` está na lista (adicione se não estiver). `localhost` serve para testes.

## 3. Criar o banco Firestore
1. Menu Build, Firestore Database, Criar banco de dados, modo de produção, escolha uma região (por exemplo, southamerica-east1).
2. Aba Regras: cole as regras abaixo e publique. Elas permitem que cada usuário leia e grave apenas os próprios dados.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## 4. Registrar o app web e copiar a configuração
1. Configurações do projeto (engrenagem), Seus apps, ícone web (</>), registre o app.
2. Copie o objeto `firebaseConfig` (apiKey, authDomain, projectId, appId).
3. Abra `estudos/firebase-config.js` no repositório e troque `window.FIREBASE_CONFIG = null;` pelo objeto copiado. A apiKey do Firebase é pública por desenho; a segurança vem do login e das regras acima.

## 5. Publicar e usar
Faça o commit e o merge. Na página de estudos aparece o botão Entrar. Crie a conta com e-mail e senha de pelo menos 8 caracteres; o progresso já salvo no navegador é mesclado com o da nuvem. Em outro dispositivo, basta entrar com a mesma conta.

## Como a mesclagem funciona
- Lições concluídas: união das duas listas.
- Respostas por questão: vale a mais recente.
- Simulados: união por data e hora.
- Prova do capítulo: maior nota e maior número de tentativas.
- Laboratórios: concluído em qualquer dispositivo vale como concluído.

## Observações
- O limite gratuito do Firebase (plano Spark) é muito maior que o uso de uma pessoa estudando.
- Para apagar seus dados na nuvem, exclua os documentos em Firestore, caminho `users/<seu-uid>`, e a conta em Authentication.
- Fontes: documentação do Firebase Authentication (https://firebase.google.com/docs/auth/web/password-auth) e regras de segurança do Firestore (https://firebase.google.com/docs/firestore/security/get-started).


## Regras em uso
O arquivo `estudos/firestore.rules` tem as regras completas usadas pela plataforma (perfil e progresso, sempre restritos ao dono da conta). Copie-o em Firestore Database, aba Regras, e publique.

Perfil (`users/<uid>/profile/main`): campos `n` (nome), `p` (foto ou ícone), `la` (último acesso), `e` (e-mail em minúsculas, copiado do login) e `sm` (resumo: cursos inscritos e lições concluídas). O administrador lê somente os perfis (consulta de grupo `profile`), nunca `tracks`, onde ficam anotações e respostas. Bloqueio: o documento `blocked/<uid>` (criado pelo painel) faz as regras negarem leitura e gravação de perfil e progresso daquela conta; o login em si só se desativa no console (Authentication).

Painel administrativo (`#/admin`): o acesso depende do documento `admins/<uid>` com o campo `role` (`super`, `admin`, `users`, `editor` ou `analyst`; funções definidas pelo super admin no próprio painel, seção Usuários). O primeiro super admin é criado à mão no console. Acesso: o documento `admins/<uid>`, criado somente à mão no console do Firebase (Firestore Database, coleção `admins`, ID do documento igual ao UID da conta em Authentication, qualquer campo). O app não cria nem altera administradores. Coleções: `config/notice` (aviso), `catalog/{id}` (título, ordem, capa, visibilidade), `courses/{id}` (conteúdo dos cursos criados no painel) e `stats/{g|t_<curso>}` (contadores anônimos). Leitura de config, catalog e courses é de qualquer conta autenticada (cursos ocultos não são sigilosos); escrita só do administrador.

O progresso também guarda, na mesma conta: anotações, favoritos, fila de revisão espaçada, meta diária, sequência, selos e plano de estudo. Cada item é mesclado pela data mais recente, ou por união, quando você usa mais de um dispositivo.
