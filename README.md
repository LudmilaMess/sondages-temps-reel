# Sondages en temps réel

Application de sondages pour trois salles. Le client Vue est servi par Nginx et le serveur Node.js utilise Express 5, TypeScript et Socket.IO. Les données restent en mémoire.

## Lancement

```bash
docker compose up --build -d
```

- Participants sur [localhost:3000](http://localhost:3000)
- Animateur sur [localhost:3000/animateur](http://localhost:3000/animateur)
- Token de test `animateur-tp`
- Pour changer le token, copier `.env.example` vers `.env` et modifier `ADMIN_TOKEN`.

## Dépôt Git

[https://github.com/LudmilaMess/sondages-temps-reel](https://github.com/LudmilaMess/sondages-temps-reel)

## Fonctionnalités

| Statut | Exigences |
| --- | --- |
| Terminées | F1 contrôle du pseudo, F2 changement de salle, F3 liste des présents |
| Terminées | F4 accès animateur, F5 ouverture, F6 clôture |
| Terminées | F7 diffusion et reprise à l’arrivée, F8 validation du vote, F9 résultats par salle, F10 un vote par pseudo |
| Terminés | B1 reconnexion et rappel du choix, B2 durée, B3 présents et votants, B4 message privé |
| Non terminées | Aucune fonctionnalité |

## Événements Socket.IO

Le transport est WebSocket. La connexion à l’espace participant (`/`) envoie `auth: { pseudo, key? }`. L’espace animateur (`/animateur`) envoie `auth: { token }`. Le client conserve la clé de reprise dans le stockage de session de l’onglet.

| Événement | Sens | Données |
| --- | --- | --- |
| `connect` | Socket.IO → client | Connexion établie, sans données |
| `connect_error` | Socket.IO → client | Erreur dont `message` donne le motif du refus ou de l’échec |
| `disconnect` | Socket.IO → client et serveur | Raison de la déconnexion |
| `participant:session` | Serveur → participant | `{ key, rooms, room, vote }`. La salle vaut `null` à la première connexion et le vote vaut `null` ou `{ pollId, choice }`. |
| `salle:rejoindre` | Participant → serveur | Nom de la salle (chaîne) |
| `salle:etat` | Serveur → participants de la salle et animateurs | État d’une salle, défini ci-dessous |
| `animateur:etat` | Serveur → animateur connecté | Tableau contenant l’état de chacune des salles |
| `sondage:ouvrir` | Animateur → serveur | `{ room, question, choices, duration? }`, durée facultative en secondes |
| `sondage:clore` | Animateur → serveur | Nom de la salle (chaîne) |
| `sondage:voter` | Participant → serveur | `{ pollId, choice }` |
| `participant:message` | Animateur → serveur | `{ room, pseudo, message }` |
| `participant:message` | Serveur → participant ciblé | `{ message }` |

Chaque commande envoyée au serveur répond à son émetteur avec un accusé Socket.IO `{ ok: true, pollId? }` ou `{ ok: false, error }`.

L’état d’une salle contient `{ room, members, poll, results, votedPresent }`. `members` liste les pseudos présents. `poll` vaut `null` ou contient `{ id, room, question, choices, open, endsAt }`. `endsAt` est une date Unix en millisecondes ou `null`. `results` est un tableau de `{ choice, count }` et `votedPresent` compte les membres actuellement présents qui ont voté pour le sondage affiché.

## Essai rapide

Ouvrir trois onglets. Connecter l’animateur dans le premier et deux pseudos différents dans les autres. Rejoindre la même salle avec les deux participants, ouvrir un sondage et voter. Déplacer un participant pour vérifier la liste des présents. Recharger l’onglet du votant pour retrouver sa salle et son choix.
