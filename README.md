# WhiteCode Desktop

WhiteCode Desktop est l’interface graphique du moteur WhiteCode. Elle permet de travailler dans un dépôt, de reprendre une conversation et de vérifier les actions proposées par l’assistant.

## Premier lancement

Installez Git, Node.js avec npm et Bun 1.4.2. Clonez ces trois dépôts dans **le même dossier**. Le desktop utilise le moteur compilé dans `WhiteCode` et récupère son module GitLab dans `WhiteCode-Extensions`.

```sh
git clone https://github.com/Paqquito/WhiteCode.git
git clone https://github.com/Paqquito/WhiteCode-Desktop.git
git clone https://github.com/Paqquito/WhiteCode-Extensions.git
cd WhiteCode
bun install --frozen-lockfile
bun scripts/build.ts --identity identity/whitecode.identity.json --profile public
cd ../WhiteCode-Desktop
npm ci --include=dev
npm start
```

Ouvrez **Paramètres → Fournisseur**. Choisissez votre serveur compatible, une API compatible OpenAI, Ollama ou llama.cpp. Renseignez les paramètres demandés, puis choisissez votre modèle pour la première conversation.

Aux lancements suivants, exécutez simplement `npm start` depuis `WhiteCode-Desktop`. Si votre moteur compilé se trouve ailleurs, créez un fichier `.env.local` ici et indiquez `DESKTOP_ENGINE_DIR=C:/dev/mon-moteur`. Le chemin doit désigner le dossier qui contient `dist/manifest.json`.

## Lire un document

Dans le panneau **Fichiers**, sélectionnez un PDF, un document Word, un classeur Excel ou une présentation PowerPoint. Le lecteur s’ouvre dans le panneau. Utilisez son sélecteur de page pour parcourir le document. Pour Excel, les pages suivent la mise en page d’impression du classeur.

Sous Windows x64, WhiteCode inclut le lecteur PDF et le moteur LibreOffice utilisé pour afficher les documents Office. La lecture fonctionne hors ligne dès l’installation de WhiteCode. Sur macOS et Linux, l’aperçu Office utilise encore LibreOffice installé sur le poste. La variable `LIBREOFFICE_PATH` permet d’y choisir son exécutable.

## Extensions et personnalisation

Installez les extensions à partir de **Plugins et skills**. Les prérequis de Bureautique et Outlook sont détaillés dans le [catalogue WhiteCode-Extensions](https://github.com/Paqquito/WhiteCode-Extensions#readme).

Pour ajouter des skills ou un plugin d’une autre source, cliquez sur **Ajouter un lien Git** et collez l’adresse d’un dépôt, d’un dossier ou d’un `SKILL.md`, depuis GitHub ou GitLab. Les formats Claude Code et Codex sont acceptés. Les skills, commandes et agents sont chargés. Les hooks et les serveurs MCP déclarés dans un plugin de ces formats sont signalés, jamais exécutés.

Le fichier d’identité du moteur détermine le nom, les couleurs, l’icône et les modules du desktop. Pour une autre distribution, compilez le moteur avec son identité et indiquez ce même fichier dans `DESKTOP_IDENTITY` lors de la construction du desktop. Voir le [format des modules natifs](MODULES.md) et le [format des panneaux et connecteurs](PLUGIN_PANELS.md).

## Vérifier ou distribuer le desktop

`npx tsc --noEmit` vérifie les types. `npm test` reconstruit le moteur et l’interface et lance la suite de tests. Sous Windows, la première construction télécharge l’archive portable publiée par The Document Foundation (213 Mio), vérifie son SHA-256 et utilise 7-Zip sur la machine de construction pour préparer le moteur. Les constructions suivantes réutilisent la copie dans `vendor/office-reader`. Pour une construction hors ligne, `WHITECODE_OFFICE_ARCHIVE` accepte le chemin de l’archive originale de la version épinglée dans `scripts/prepare-office-reader.ts`.

Sous Windows x64, `npm run package:windows` prépare l’application dans `release/`. Distribuez le dossier entier. Pour produire un installeur par utilisateur, indiquez le chemin de `ISCC.exe` dans `INNO_SETUP_COMPILER`.

## Licence

Le desktop est sous [licence MIT](LICENSE). Les [notices des dépendances](THIRD_PARTY_NOTICES.txt) accompagnent l’application. Electron fournit aussi sa licence et les crédits de Chromium. Après une mise à jour des dépendances, régénérez les notices avec `bun ../WhiteCode-Extensions/scripts/dependency-notices.ts . @anthropic-ai/sdk`.
