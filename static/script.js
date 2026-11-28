// Vide car le site est maintenant servi par FastAPI lui-même : les appels
// vers "/musique-du-jour" etc. restent sur la même origine, en local comme
// une fois déployé. Plus besoin de CORS ni d'adresse à changer au déploiement.
const API_URL = "";
let player;
let musiqueDuJour = null;
let tentatives = 0;
const MAX_TENTATIVES = 5;
let partieTerminee = false;
let essais = []; // Les propositions ratées, affichées dans les cases sous le titre
let ytApiPrete = false; // Permet de savoir si le script Google est chargé

// --- 1. INITIALISATION DE LA PAGE ---
async function initialiserJeu() {
    try {
        // A. On va chercher la musique du jour
        const resMusique = await fetch(`${API_URL}/musique-du-jour`);
        if (!resMusique.ok) {
            throw new Error("Le serveur n'a pas de musique à proposer pour l'instant.");
        }
        musiqueDuJour = await resMusique.json();

        // A bis. On affiche le petit badge "Blind Test n°X"
        const badgeJour = document.getElementById("badge-jour");
        if (badgeJour && musiqueDuJour.numero_jour) {
            badgeJour.innerText = `Blind Test n°${musiqueDuJour.numero_jour}`;
        }

        // B. On regarde dans la mémoire du navigateur pour bloquer la triche au F5
        chargerSauvegarde();

        // C. On prévient le lecteur YouTube qu'on a reçu la musique
        essayerCreerLecteur();

        // D. On va chercher la liste de tous les jeux
        const resJeux = await fetch(`${API_URL}/liste-jeux`);
        const listeJeux = await resJeux.json();
        
        // E. On remplit la balise <datalist> invisible
        const dataList = document.getElementById("liste-jeux-options");
        listeJeux.forEach(jeu => {
            const option = document.createElement("option");
            option.value = jeu;
            dataList.appendChild(option);
        });
    } catch (error) {
        document.getElementById("message-resultat").innerHTML = "❌ Impossible de se connecter à l'API.";
    }
}

// --- GESTION DE LA MÉMOIRE (LOCALSTORAGE) ---
function chargerSauvegarde() {
    const sauvegarde = JSON.parse(localStorage.getItem("vgm_blindtest_sauvegarde"));
    
    // Si on trouve une sauvegarde ET qu'elle correspond à la musique d'aujourd'hui
    if (sauvegarde && sauvegarde.id_piste === musiqueDuJour.id_piste) {
        tentatives = sauvegarde.tentatives;
        partieTerminee = sauvegarde.partieTerminee;
        essais = Array.isArray(sauvegarde.essais) ? sauvegarde.essais : [];

        document.getElementById("texte-compteur").innerText = `Essais : ${tentatives} / ${MAX_TENTATIVES}`;
        afficherEssais(false);
        
        if (partieTerminee) {
            document.getElementById("input-jeu").disabled = true;
            document.getElementById("btn-valider").disabled = true;
            
            const messageDiv = document.getElementById("message-resultat");
            if (sauvegarde.victoire) {
                messageDiv.innerHTML = `<span style="color: #7c5cff;">T'as déjà trouvé mon pauvre casse toi et reviens demain !</span>`;
                ouvrirRideaux(sauvegarde.titre, true, true);
            } else {
                messageDiv.innerHTML = `<span style="color: #ff4d6d;">Haha looser t'as perdu tu vas chialer ? Casse toi et reviens demain !</span>`;
                ouvrirRideaux(sauvegarde.titre, true, false);
            }
        }
    } else {
        // Nouveau jour : on vide la mémoire
        localStorage.removeItem("vgm_blindtest_sauvegarde");
    }
}

function sauvegarderProgression(victoire, titre) {
    const etatActuel = {
        id_piste: musiqueDuJour.id_piste,
        tentatives: tentatives,
        partieTerminee: partieTerminee,
        victoire: victoire,
        titre: titre || null,
        essais: essais
    };
    localStorage.setItem("vgm_blindtest_sauvegarde", JSON.stringify(etatActuel));
}

// --- LES RIDEAUX : en fin de partie, les deux panneaux s'écartent ---
// victoire = true : carte "Tu as trouvé le jeu" ; false : carte "C'était..."
function ouvrirRideaux(titre, instantane, victoire) {
    const scene = document.getElementById("scene");

    if (victoire) {
        const nbEssais = tentatives + 1; // tentatives ne compte que les échecs
        document.getElementById("revelation-kicker").textContent = "Tu as trouvé le jeu";
        document.getElementById("revelation-titre").textContent = titre || "Bravo !";
        document.getElementById("revelation-details").textContent =
            nbEssais === 1 ? "Trouvé du premier coup." : `Trouvé en ${nbEssais} essais.`;
    } else {
        scene.classList.add("perdu");
        document.getElementById("revelation-kicker").textContent = "Pas cette fois. C'était…";
        document.getElementById("revelation-titre").textContent = titre || "Le jeu du jour";
        document.getElementById("revelation-details").textContent = "5 essais, aucun dans le mille.";
    }

    if (instantane) {
        // Retour sur la page : pas d'animation, on affiche directement l'état final
        scene.classList.add("sans-anim", "gagne");
        requestAnimationFrame(() => requestAnimationFrame(() => scene.classList.remove("sans-anim")));
    } else {
        scene.classList.add("gagne");
    }
}

// --- LES CASES D'ESSAIS ---
// animerDernier : fait glisser la case qui vient d'être remplie
function afficherEssais(animerDernier) {
    const cases = document.querySelectorAll("#liste-essais li");
    cases.forEach((li, i) => {
        li.className = "";
        li.textContent = "";
        if (i < essais.length) {
            li.classList.add("rate");
            const texte = document.createElement("span");
            texte.textContent = essais[i]; // textContent : pas d'injection HTML possible
            li.appendChild(texte);
            li.title = essais[i];
            if (animerDernier && i === essais.length - 1) li.classList.add("ajout");
        } else {
            li.removeAttribute("title");
            if (i === essais.length && !partieTerminee) li.classList.add("suivant");
        }
    });
}

// --- 2. GESTION DU LECTEUR YOUTUBE INVISIBLE ---
function onYouTubeIframeAPIReady() {
    ytApiPrete = true;
    essayerCreerLecteur();
}

// La fonction qui vérifie que tout est prêt avant de créer le lecteur
function essayerCreerLecteur() {
    if (ytApiPrete && musiqueDuJour && !player) {
        player = new YT.Player('lecteur-yt', {
            videoId: musiqueDuJour.youtube_id,
            playerVars: {
                'start': musiqueDuJour.timestamp_debut,
                'controls': 0,
                'disablekb': 1,
                'rel': 0
            },
            events: {
            'onReady': function(event) {
                const btnPlay = document.getElementById("btn-play");
                btnPlay.innerHTML = `<svg viewBox="0 0 24 24" width="32" height="32"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>`;
                btnPlay.disabled = false;
                
                // On affiche la durée totale dès que la vidéo est prête
                setTimeout(mettreAJourBarre, 500);
            },
            // NOUVEAU : On écoute si la musique est en lecture ou en pause
            'onStateChange': function(event) {
                if (event.data === YT.PlayerState.PLAYING) {
                    // Si ça joue, on actualise la barre rouge très rapidement (toutes les 100ms)
                    intervalProgression = setInterval(mettreAJourBarre, 100);
                } else {
                    // Si on fait pause, on arrête d'actualiser
                    clearInterval(intervalProgression);
                }
            }
        }
        });
    }
}

document.getElementById("btn-play").addEventListener("click", () => {
    if (player && typeof player.playVideo === "function") player.playVideo();
});

document.getElementById("btn-pause").addEventListener("click", () => {
    if (player && typeof player.pauseVideo === "function") player.pauseVideo();
});

// --- 3. VÉRIFICATION DE LA RÉPONSE ---
document.getElementById("btn-valider").addEventListener("click", async () => {
    if (partieTerminee) return;

    const input = document.getElementById("input-jeu");
    const proposition = input.value.trim();
    const messageDiv = document.getElementById("message-resultat");

    if (!proposition) return;

    // Même jeu déjà tenté : on ne gaspille pas un essai
    if (essais.some(e => e.toLowerCase() === proposition.toLowerCase())) {
        messageDiv.innerHTML = `<span style="color: #86868f;">Tu as déjà essayé celui-là.</span>`;
        input.value = "";
        return;
    }

    const dernierEssai = tentatives + 1 >= MAX_TENTATIVES;

    try {
        const res = await fetch(`${API_URL}/verifier-reponse`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ proposition: proposition, dernier_essai: dernierEssai })
        });

        const resultat = await res.json();

        if (resultat.victoire) {
            partieTerminee = true;
            messageDiv.innerHTML = `<span style="color: #7c5cff;">🎉 ${resultat.message}</span>`;
            if (player) player.pauseVideo();
            input.disabled = true;
            document.getElementById("btn-valider").disabled = true;
            
            const titre = resultat.titre || proposition;
            sauvegarderProgression(true, titre);
            ouvrirRideaux(titre, false, true);
        } else {
            tentatives++;
            essais.push(proposition);
            document.getElementById("texte-compteur").innerText = `Essais : ${tentatives} / ${MAX_TENTATIVES}`;
            input.value = ""; // On vide le champ
            
            if (tentatives >= MAX_TENTATIVES) {
                partieTerminee = true;
                messageDiv.innerHTML = `<span style="color: #ff4d6d;">Bouboubou t'as pas trouver t'es vraiment trop nul reviens demain !</span>`;
                input.disabled = true;
                document.getElementById("btn-valider").disabled = true;
                if (player) player.pauseVideo();

                afficherEssais(true);
                sauvegarderProgression(false, resultat.titre);
                // On laisse le temps de voir la 5e case se remplir avant d'ouvrir
                setTimeout(() => ouvrirRideaux(resultat.titre, false, false), 700);
            } else {
                messageDiv.innerHTML = `<span style="color: #ff4d6d;">❌ ${resultat.message}</span>`;
                afficherEssais(true);
                sauvegarderProgression(false);
            }
        }
    } catch (error) {
        console.error(error);
    }
});

// Entrée dans le champ = clic sur Valider
document.getElementById("input-jeu").addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("btn-valider").click();
});

// --- 4. GESTION DE LA BARRE DE PROGRESSION ---
let intervalProgression;

function formatTemps(secondes) {
    if (isNaN(secondes) || secondes < 0) return "0:00";
    const m = Math.floor(secondes / 60);
    const s = Math.floor(secondes % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function mettreAJourBarre() {
    if (player && typeof player.getCurrentTime === "function") {
        const currentTime = player.getCurrentTime();
        const duration = player.getDuration();
        if (duration > 0) {
            const pourcentage = (currentTime / duration) * 100;
            const barre = document.getElementById("barre-lecture");
            
            barre.value = pourcentage;
            document.getElementById("temps-actuel").innerText = formatTemps(currentTime);
            document.getElementById("temps-total").innerText = formatTemps(duration);
            
            // On remplit la barre au fur et à mesure (couleur gérée par le CSS)
            barre.style.setProperty("--progres", pourcentage + "%");
        }
    }
}

// Si le joueur clique sur la barre pour avancer/reculer dans la musique
document.getElementById("barre-lecture").addEventListener("input", (e) => {
    if (player && typeof player.getDuration === "function") {
        const pourcentage = e.target.value;
        const duration = player.getDuration();
        const nouveauTemps = (pourcentage / 100) * duration;
        
        player.seekTo(nouveauTemps, true);
        document.getElementById("temps-actuel").innerText = formatTemps(nouveauTemps);
        e.target.style.setProperty("--progres", pourcentage + "%");
    }
});

// On lance la machine
afficherEssais(false);
initialiserJeu();