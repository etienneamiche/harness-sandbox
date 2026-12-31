---
name: release
description: Publie une version du projet — branche release/x.y.z, version proposée et CHANGELOG généré par git-cliff depuis les commits, contrôles (tests, lint, ARCHITECTURE.md, milestone), PR revue par /audit-pr, fusion, tag vX.Y.Z et release GitHub — toutes les écritures par git-ops. À utiliser dès que l'utilisateur veut sortir, publier, livrer ou taguer une version (« /release », « fais la release », « on sort la 1.4 », « publie une version », « tague la v0.3.0 », « prépare la release », « où en est la release ? »), et pour reprendre une release commencée. Pas pour envoyer une feature en revue (/ship), relire ou fusionner une PR ordinaire (/audit-pr), ni coder une issue (/feature).
argument-hint: "[x.y.z] [essai]"
---

# /release

Une release regroupe les features fusionnées depuis la dernière version, et les publie sous un numéro : un tag `vX.Y.Z` sur `main`, une section de `CHANGELOG.md` et une release GitHub. Elle passe par une PR et `/audit-pr`, comme tout changement.

Chacun son rôle : la session principale **prépare** (version, changelog, contrôles) et rédige les briefs. **`git-ops`** fait toutes les écritures Git et GitHub : issue, branche, commit, push, PR, fusion, tag, release. Le hook `git-guard` les refuse aux autres. `auditor` relit chaque PR, et l'**utilisateur** valide la version, le changelog et chaque fusion.

**Ce que la CI fait ensuite** : dans une app, le tag construit les images et les pousse sur GHCR (`images.yml`). `/release` ouvre alors la PR de version dans `homelab`, que l'utilisateur fusionne : ArgoCD déploie à ce moment-là, pas avant.

**Mode essai** : si l'utilisateur demande un essai ou « sans publier », rien ne part sur GitHub et aucune branche n'est créée. Les étapes 1 à 3 se font normalement. La version, la section du changelog, les résultats des contrôles et les briefs qui auraient suivi vont dans le fichier qu'il indique, ou par défaut dans `Join-Path ([IO.Path]::GetTempPath()) "release-vX.Y.Z.md"`, hors du dépôt. À la fin, remettre la copie sur sa branche de départ.

## 1. Situer le dépôt et la release

- `git fetch origin --tags`. La release part de `origin/main`, et sa PR se fusionne en squash, comme une feature. Un correctif urgent suit le même chemin : `/feature`, puis `/release`.
- **Un ancien `develop` ?** Si `git ls-remote --heads origin refs/heads/develop` rend une ligne, s'arrêter : le tag serait posé sur un `main` en retard. Donner à l'utilisateur la marche à suivre de `/feature` (étape 2).
- **Une release inachevée** se reprend au lieu d'en commencer une autre. Ces contrôles se font à chaque `/release`, même sans branche de release : en squash, `merge-pr.ps1` supprime la branche à la fusion. Reprendre au premier qui échoue :
  1. **La dernière version du changelog est taguée** : la première ligne `## [X.Y.Z]` de `git show origin/main:CHANGELOG.md` a son tag (`git ls-remote --tags origin vX.Y.Z`). Pas de `CHANGELOG.md` sur `main`, ou aucune section versionnée : aucune release n'a encore été faite par `/release`, rien à contrôler ici. Sinon, la release X.Y.Z est fusionnée mais pas taguée : étape 6, avec sa PR (`gh pr list --state merged --head release/X.Y.Z --json number,mergeCommit`). **Sans PR de release fusionnée** (CHANGELOG écrit à la main, tags sans `v`…), il n'y a pas de commit à taguer : s'arrêter et montrer l'écart à l'utilisateur, sans rien taguer.
  2. **Ce tag a sa release GitHub** (`gh release view vX.Y.Z`). Sinon : étape 6, dernière commande.
  3. **Aucune branche `release/*` n'est en cours** : pour chaque branche (`git ls-remote --heads origin 'release/*'`), lire sa PR (`gh pr list --state all --head <branche> --json number,state`) :
     - sans PR : étape 4, à partir du commit du changelog ;
     - PR ouverte : étape 5 ;
     - PR fusionnée : la branche n'est plus en cours, les contrôles 1 et 2 couvrent la suite. Proposer sa suppression (par `git-ops` : le hook la soumet à la confirmation de l'utilisateur), et continuer.

  Une reprise à l'étape 5 ou au-delà ne déplace pas la copie : la suite du point 1 ne s'applique qu'à une release qui commence.
- **La copie de travail** doit être propre (`git status --porcelain --untracked-files=all` vide) : la release se prépare sur le code exact de `main`, pas sur un travail en cours. Sinon, s'arrêter et le dire. Noter la branche courante (`git branch --show-current`), puis se placer sur `main` : `git switch --detach origin/main`. **Chaque fois que le skill s'arrête**, en essai comme en vrai, et à la fin de la release, remettre la copie sur cette branche (`git switch <branche>`).
- **git-cliff** : `git cliff --version` et un `cliff.toml` à la racine. Sans eux, s'arrêter : git-cliff s'installe par `winget install orhun.git-cliff`, et `cliff.toml` vient du harness.
- **Le dernier tag** se lit sur `main`, où il est posé : `git describe --tags --abbrev=0 --match 'v[0-9]*' origin/main`. Aucun tag : c'est la première release.
- **Rien à publier** : `git log --oneline --no-merges <tag>..HEAD` est vide. S'arrêter et le dire.

## 2. Proposer la version et le changelog

- **La version** : `git cliff --bumped-version`. Une feature monte le mineur, un correctif le patch, un changement cassant le majeur (le mineur avant 1.0). Une version donnée en argument la remplace, si elle est plus grande que le dernier tag. Dans tous les cas, la version ne doit être ni déjà taguée (`git ls-remote --tags origin vX.Y.Z`), ni déjà une section de `CHANGELOG.md` : sinon, s'arrêter, c'est une release inachevée à reprendre.
- **Rien dans le changelog** : si `--bumped-version` rend le dernier tag, ou si la section n'a aucune entrée, les commits depuis le tag sont tous ignorés par git-cliff (`docs`, `chore`…). S'arrêter et le dire, en les citant : une release sans changement visible n'a pas de raison d'être.
- **La section** : `git cliff --unreleased --tag vX.Y.Z --strip header`. Elle reprend les commits Conventional Commits, groupés à la manière de Keep a Changelog (Added, Changed, Fixed, et Security pour le scope `security`). git-cliff ignore les commits `docs`, `test`, `build`, `ci`, `chore` et `style`, et ceux qui ne suivent pas le format : les citer à part, pour que l'utilisateur voie ce qui manque.
- La relire : une entrée obscure se reformule dans la section, en anglais, sans toucher aux commits.
- Montrer à l'utilisateur le dernier tag, les commits, la version proposée et la section, puis **attendre sa validation**. Les corrections s'appliquent avant toute écriture.

## 3. Contrôler avant de publier

Sur le code de `main`, où la copie est placée :

- **Les tests et le lint** : `scripts/test.ps1` et `scripts/lint.ps1` s'ils existent (`pwsh -NoProfile -File …`). Un échec arrête la release : la correction passe par `/feature`.
- **`ARCHITECTURE.md`** : appeler le subagent `cartographer`, sans paramètre `model`, pour comparer le document au code. Trier ce qu'il rend :
  - **un écart** : un composant, un flux ou une donnée que le document décrit autrement que le code, qu'il omet ou qui n'existe plus. Il bloque la release, car `ARCHITECTURE.md` reflète le code réel à chaque version. La correction passe par sa propre PR, puis `/release` reprend ;
  - **pas un écart** : le texte du modèle, comme le renvoi vers `docs/adr/` quand aucun ADR n'est encore écrit, ou une section vide sur un sujet que le projet n'a pas. Le dire, sans bloquer.
- **Le milestone** de la version (`gh api "repos/{owner}/{repo}/milestones?state=all" --jq '.[] | {title, number}'`, titre `vX.Y.Z` ou `X.Y.Z`) : lister ses issues encore ouvertes (`gh issue list --milestone "<titre>" --state open --json number,title`). Les signaler, sans bloquer : l'utilisateur décide de les reporter à la version suivante ou d'attendre.

## 4. Ouvrir la release

**L'issue de la release** : chaque commit et chaque fusion citent une issue (`(#n)`). Chercher `Release vX.Y.Z` parmi les issues ouvertes (`gh issue list --state open --search "Release vX.Y.Z in:title" --json number,title`), sinon `git-ops` la crée. Son corps reprend la section du changelog.

**Le changelog** : insérer la section dans `CHANGELOG.md`, juste avant la première version (`## [`). Un `CHANGELOG.md` absent se crée par `git cliff --tag vX.Y.Z -o CHANGELOG.md`, qui écrit aussi l'en-tête et l'historique. Une section `## [Unreleased]` écrite à la main se fusionne dans la nouvelle, avec l'accord de l'utilisateur.

Écrire le corps de l'issue et la description de la PR dans des fichiers hors du dépôt (`Join-Path ([IO.Path]::GetTempPath()) "release-vX.Y.Z-issue.md"` et `"…-pr.md"`). La PR, en français :

```
Closes #<n>

## Ce que fait la PR
Release vX.Y.Z : <résumé en une phrase>.

## Changelog
<la section>

## Contrôles
<tests, lint, ARCHITECTURE.md, milestone : ce qui a été lancé et le résultat>

## Après la fusion
Tag vX.Y.Z, release GitHub.
```

Puis appeler `git-ops`, **sans paramètre `model`** :

```
/release vX.Y.Z, depuis origin/main. La copie est sur origin/main, en HEAD détaché.
1. <Issue : gh issue create --title "Release vX.Y.Z" --body-file '<fichier-issue>' | Issue #<n> existante : rien à faire.>
2. Branche : git switch -c release/X.Y.Z
3. Ajouter CHANGELOG.md, et aucun autre fichier, puis commiter avec ce message, tel quel : chore(release): prepare vX.Y.Z (#<n>)
4. Pousser : git push -u origin release/X.Y.Z
5. PR : gh pr create --base main --head release/X.Y.Z --title "Release vX.Y.Z" --body-file '<fichier-pr>'
Si une étape échoue ou si un hook la refuse, arrête-toi et rapporte le message exact.
Rends : le numéro de l'issue, le SHA du commit, l'URL de la PR.
```

**Le titre entre guillemets doubles**, comme dans `/ship` : une apostrophe fermerait une chaîne entre apostrophes.

## 5. Faire relire et fusionner

Proposer **`/audit-pr <p>`**. Après un verdict `approve` et l'accord de l'utilisateur, appeler `git-ops` avec la commande exacte, à appliquer telle quelle :

```
/release vX.Y.Z : fusionne la PR #<p>, approuvée par auditor, avec cette commande telle quelle :
pwsh -NoProfile -File .harness/tools/merge-pr.ps1 -Pr <p> -Subject "chore(release): vX.Y.Z (#<n>)"
Si le script refuse, arrête-toi et rapporte le message exact.
```

Une demande de changements se corrige sur la branche de release, par un commit de `git-ops`, puis `/audit-pr` repasse.

## 6. Taguer et publier

Le commit fusionné : `gh pr view <p> --json mergeCommit --jq .mergeCommit.oid`. Écrire les notes de la release (la section, sans sa ligne de titre) dans `Join-Path ([IO.Path]::GetTempPath()) "release-vX.Y.Z-notes.md"`, puis appeler `git-ops` :

```
/release vX.Y.Z : la PR #<p> est fusionnée dans main (commit <sha>).
1. git fetch origin
2. git tag -a vX.Y.Z <sha> -m "vX.Y.Z"
3. git push origin vX.Y.Z   (le tag seul : ni --tags, ni la branche)
4. gh release create vX.Y.Z --verify-tag --title "vX.Y.Z" --notes-file '<fichier-notes>'
Si une étape échoue ou si un hook la refuse, arrête-toi et rapporte le message exact.
Rends : l'URL de la release.
```

Si seule l'étape 4 échoue, le tag est publié : ne relancer que `gh release create`.

**La PR de version** (app avec `.github/workflows/images.yml`, sinon passer), une fois la release créée. Appeler `git-ops` :

```
/release vX.Y.Z : ouvre la PR de version dans homelab, avec cette commande telle quelle (elle attend les images, 8 minutes au plus ; lui laisser 10 minutes, la durée maximale d'une commande) :
pwsh -NoProfile -File .harness/tools/open-version-pr.ps1 -Version X.Y.Z -Issue <n>
Rends : sa dernière ligne, telle quelle.
```

- **Une PR ouverte** : donner son URL à l'utilisateur, qui la fusionne lui-même. Ne pas proposer de le faire. `/audit-pr` peut la relire, depuis `homelab`.
- **L'app n'est pas déployée**, ou déjà à cette version : rien à faire, le dire.
- **Les images ont échoué ou tardent** : montrer le passage de `images.yml`. Le script se relance sans risque, une fois les images publiées. Le compte rendu n'attend pas.

## 7. Rendre compte

```
**/release vX.Y.Z** — <publiée | essai | arrêtée : <raison>>

Tag : vX.Y.Z sur <sha court> · Release : <URL>
PR : #<p> (release)
Changelog : <n> entrées (<Added a, Fixed b…>)
Contrôles : tests <…>, lint <…>, ARCHITECTURE.md <à jour | écart : …>, milestone <…>
Déploiement : <PR de version dans homelab : <URL>, à fusionner par toi | app pas déployée | images en échec : <URL> | sans objet>
```

En mode essai, rappeler le fichier écrit. Dans tous les cas, remettre la copie sur sa branche de départ (`git switch <branche>`).
