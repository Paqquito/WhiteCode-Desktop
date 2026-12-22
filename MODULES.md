# Modules natifs du desktop

Le build lit la section `desktop` de l’identité validée par le moteur. Les modules natifs ont accès au processus Electron principal. La personne qui construit la distribution en choisit le code et la révision. Le catalogue de plugins installables reste accessible dans les paramètres.

```json
{
  "desktop": {
    "modules": ["gitlab"],
    "extensionCatalogs": [
      { "repository": "https://git.example/team/plugins.git", "ref": "v1.0.0" }
    ]
  }
}
```

Le build cherche chaque identifiant dans `../WhiteCode-Extensions/modules`. L’option répétable `--modules <dossier>` ajoute des dossiers. Une absence ou un doublon arrête la construction. Une identité sans modules produit le desktop seul. Le nom du produit, le profil utilisateur et l’accent proviennent du [fichier d’identité du moteur](https://github.com/Paqquito/WhiteCode/blob/main/docs/marque-blanche.md).

## Contrat de la version 1

Dans chaque dossier de module, `module.json` déclare les points d’entrée et les ressources facultatives.

```json
{ "apiVersion": 1, "main": "main.ts", "renderer": "renderer.tsx", "assets": ["notice.txt"] }
```

- Le processus principal appelle l’export `register(host)` au démarrage. `host.directory` est le dossier privé du module sous le profil du produit. `host.registerIpc(nom, handler)` déclare une opération accessible à l’interface de confiance. Le module valide les arguments et gère les autorisations liées aux écritures.
- Le rendu exporte `views` avec `label`, et éventuellement les composants React `Settings` et `Panel`. Ils reçoivent `call(méthode, arguments)`. Le panneau reçoit aussi le dossier du projet, la session active, une fonction pour préparer un message et la fonction de fermeture. Les jetons et les requêtes authentifiées restent dans le processus principal.
- Les ressources déclarées sont copiées sous `dist/modules/<identifiant>/`. Les chemins doivent rester dans le dossier du module.
- Les interfaces TypeScript sont dans [le contrat de modules](packages/desktop-modules/index.d.ts). Le module GitLab du dépôt WhiteCode-Extensions illustre les deux points d’entrée.
- Les catalogues additionnels sont lus via Git et son gestionnaire d’identifiants. Une erreur est affichée avec le catalogue et un lancement ultérieur réessaie. Après une première installation réussie, l’utilisateur peut supprimer la source ou choisir une autre référence.

## Services fournis par une distribution

Pour adapter un service du desktop à la compilation, ajoutez une entrée dans `provides`. Les noms disponibles sont les entrées `#desktop/` de [package.json](package.json). Leur valeur dans le paquet du desktop désigne l’implémentation WhiteCode par défaut. Le module peut importer les composants partagés via les entrées `#desktop-kit/`. Les chemins de son manifeste sont relatifs à son propre dossier.

```json
{
  "apiVersion": 1,
  "provides": { "account-views": "account.tsx" },
  "styles": ["account.css"],
  "requires": ["authentication"]
}
```

Certains services servent à compléter le desktop sans recopier un fichier :

- `session-extensions` ([contrat](src/shared/sessionExtensions.ts)) joint des données aux messages, relit un message complété, déclare les commandes « / » de la distribution, nomme ses outils et type la connexion qu’un outil ouvre pendant un tour. Le processus principal la signale par `EngineManager.setConnection`. Par défaut, il n’ajoute rien.
- `composer-extensions` ([contrat](src/renderer/composer/composerExtensions.tsx)) ajoute des commandes près du bouton d’envoi, nomme les pièces jointes de la distribution, permet d’en envoyer sans texte et précise la demande d’accès complet. Par défaut, il n’ajoute rien.
- `cell-extensions` ([contrat](src/renderer/session/cellExtensions.tsx)) complète les messages envoyés, entoure la conversation, affiche un avertissement au-dessus de la saisie et la carte d’une connexion en cours. Par défaut, il n’ajoute rien.
- `repository-forge` ([contrat](src/renderer/panels/ForgeWorkflow.tsx)) remplace le formulaire des pull requests pour les dépôts reconnus par la fonction `forgeProject` passée à `registerVcsIpc`. Par défaut, aucun dépôt n’est reconnu et le formulaire GitHub reste affiché.

Le sélecteur de modèle est commun à toutes les distributions. Celle qui ajoute un fournisseur remplace `model-selection` (`catalogModels` choisit les modèles proposés, `effortControls` le réglage de la réflexion) et `provider-state` (`modelSetup` désigne le réglage à ouvrir quand aucun modèle n’est utilisable).

Le build refuse un service inconnu, deux fournisseurs d’un même service, une dépendance absente ou un chemin sortant du module. `styles` ajoute les feuilles de style sélectionnées au rendu. Les entrées `main` et `renderer` restent adaptées aux fonctionnalités indépendantes qui ajoutent simplement des commandes ou un panneau.

Pour vérifier une distribution personnalisée, lancez `bun build.ts --modules <dossier> --compiler-config <fichier.json>` avec l’identité et le moteur correspondants, puis `node node_modules/typescript/bin/tsc --noEmit -p <fichier.json>`. Le compilateur vérifie ensemble les services choisis et leurs appelants.
