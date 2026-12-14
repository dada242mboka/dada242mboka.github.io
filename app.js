const app = document.querySelector("#app");
const supabaseClient = window.munuSupabase || null;
const nativeLocationBridge = window.munuNative || null;
const isNativeMunuApp = Boolean(nativeLocationBridge && nativeLocationBridge.isNative);
const BACKGROUND_LOCATION_HEARTBEAT_MS = 4 * 60 * 1000;
const BACKGROUND_LOCATION_MOVE_THRESHOLD_METERS = 50;
const NEWS_FEED_PAGE_SIZE = 8;
const FRIEND_PHOTO_PAGE_SIZE = 8;
const NEWS_CONFLICT_AUTO_DISMISS_MS = 7000;
const MESSAGE_SEARCH_MAX_TERMS = 6;
let mediaExpiryToastTimer = null;
let mediaExpiryToast = null;
let notificationAudioContext = null;
const notificationSoundPresets = [
  { id: "carillon", label: "Carillon", frequencies: [880, 1174], waveform: "sine", interval: 0.14, duration: 0.13, volume: 0.075 },
  { id: "doux", label: "Doux", frequencies: [659, 784], waveform: "sine", interval: 0.18, duration: 0.16, volume: 0.055 },
  { id: "clair", label: "Clair", frequencies: [1046, 1318, 1568], waveform: "triangle", interval: 0.11, duration: 0.1, volume: 0.055 },
  { id: "double", label: "Double", frequencies: [698, 880, 698], waveform: "triangle", interval: 0.11, duration: 0.09, volume: 0.07 }
];

const savedLanguage = localStorage.getItem("munu-language");
const languagePromptPending = savedLanguage !== "fr" && savedLanguage !== "en";

const state = {
  language: savedLanguage === "en" ? "en" : "fr",
  languagePromptPending,
  step: 0,
  gender: "",
  birth: "",
  visibility: "Tous",
  interests: [],
  auth: "Téléphone",
  phone: "",
  email: "",
  user: null,
  isLogin: false,
  authError: "",
  dashboardView: "menu",
  viewedProfile: null,
  viewedProfileReturnView: null,
  profileReturnConversation: null,
  viewedProfilePosts: [],
  viewedProfilePostsLoading: false,
  viewedProfilePostsError: "",
  viewedProfileReels: [],
  viewedProfileReelsLoading: false,
  viewedProfileReelsError: "",
  viewedProfileTab: "posts",
  viewedProfileRequestId: null,
  profileName: "Lina",
  profileBio: "Curieuse du quartier · toujours partante pour découvrir une bonne adresse 🌿",
  profileSeed: "Lina",
  profilePhotoType: "avatar",
  profileImageData: "",
  profileAvatarPath: "",
  profileVisibility: "everyone",
  profileTab: "posts",
  profilePosts: [],
  profilePostsLoading: false,
  profilePostsError: "",
  profileReels: [],
  profileReelsLoading: false,
  profileReelsError: "",
  friendCount: 0,
  autoScan: localStorage.getItem("munu-auto-scan") !== "false",
  allowMessages: true,
  theme: "light",
  includeHomeAreaProfiles: false,
  conversationWallpapers: Object.create(null),
  activeConversationId: null,
  location: null,
  locationStatus: "idle",
  locationError: "",
  nearbyProfiles: [],
  locationWatchId: null,
  backgroundLocationEnabled: false,
  backgroundLocationStatusMessage: "",
  backgroundLocationWatcherId: null,
  backgroundLocationStartPromise: null,
  backgroundLocationLastSyncAt: 0,
  backgroundLocationLastSyncedPosition: null,
  activeChatChannel: null,
  notificationChannel: null,
  friendPhotoFeedChannel: null,
  friendPhotoFeedRequestId: 0,
  newsFeedRequestId: 0,
  newsFeedObserver: null,
  notificationHistoryRequestId: 0,
  newsRefreshTimer: null,
  newsPendingRetries: 0,
  youtubeSearchRequestId: 0,
  youtubeCommentsCache: Object.create(null)
};

document.addEventListener("pointerdown", unlockNotificationAudio, { once: true });
document.addEventListener("keydown", unlockNotificationAudio, { once: true });

const englishText = {
  "Munu - Rencontre proche de chez toi": "Munu - Meet people nearby",
  "● À moins de 2 km": "● Within 2 km",
  "Rencontrez près de chez vous.": "Meet people nearby.",
  "Découvrez les personnes, les idées et les moments qui vous entourent.": "Discover the people, ideas and moments around you.",
  "Créer mon profil": "Create my profile",
  "J'ai déjà un compte": "I already have an account",
  "Retour": "Back",
  "Parlez-nous de vous": "Tell us about yourself",
  "Quelques informations pour personnaliser votre expérience.": "A few details to personalize your experience.",
  "Prénom": "First name",
  "Genre": "Gender",
  "Femme": "Woman",
  "Homme": "Man",
  "Autre": "Other",
  "Date de naissance": "Date of birth",
  "Votre prénom": "Your first name",
  "Qui peut voir votre profil ?": "Who can see your profile?",
  "Moins de 18 ans": "Under 18 only",
  "- 18 ans": "Under 18 only",
  "Tous": "Everyone",
  "Tout le monde": "Everyone",
  "Continuer": "Continue",
  "Complétez votre prénom, genre et date de naissance.": "Please enter your first name, gender and date of birth.",
  "Vous devez avoir au moins 15 ans pour rejoindre Munu.": "You must be at least 15 to join Munu.",
  "Vos centres d'intérêt": "Your interests",
  "Choisissez au moins 3 thèmes qui vous ressemblent.": "Choose at least 3 interests that represent you.",
  "Musique": "Music",
  "Voyage": "Travel",
  "Cuisine": "Cooking",
  "Sport": "Sports",
  "Cinéma": "Movies",
  "Nature": "Nature",
  "Lecture": "Reading",
  "Art": "Art",
  "Jeux": "Gaming",
  "Mode": "Fashion",
  "Confirmer mes choix": "Confirm my choices",
  "Sélectionnez au moins 3 centres d'intérêt.": "Choose at least 3 interests.",
  "Créer mon compte Munu": "Create your Munu account",
  "Connectez-vous à Munu": "Sign in to Munu",
  "Aucun code ne sera envoyé. Utilisez un e-mail ou numéro vous appartenant et un mot de passe pour retrouver votre compte sur un autre appareil. Le contact ne sera pas vérifié.": "No code will be sent. Use an email address or phone number that belongs to you and a password to access your account on another device. The contact will not be verified.",
  "Numéro et mot de passe": "Phone number and password",
  "Adresse e-mail et mot de passe": "Email address and password",
  "Créer un mot de passe": "Create a password",
  "Mot de passe": "Password",
  "Confirmez le mot de passe": "Confirm your password",
  "Au moins 8 caractères": "At least 8 characters",
  "Le mot de passe doit contenir au moins 8 caractères.": "Your password must be at least 8 characters long.",
  "Les mots de passe ne correspondent pas.": "The passwords do not match.",
  "Créer mon compte": "Create account",
  "Se connecter": "Sign in",
  "Création du compte...": "Creating account...",
  "Connexion en cours...": "Signing in...",
  "Désactivez « Confirm email » dans Authentication > Providers pour créer un compte sans e-mail de confirmation.": "Disable “Confirm email” in Authentication > Providers to create an account without an email confirmation.",
  "Désactivez « Confirm phone » dans Authentication > Providers pour créer un compte sans SMS de confirmation.": "Disable “Confirm phone” in Authentication > Providers to create an account without SMS confirmation.",
  "Aucune session de connexion n’a été créée.": "No sign-in session was created.",
  "Impossible d’enregistrer votre profil : ": "Could not save your profile: ",
  "Impossible d’enregistrer ce réglage : ": "Could not save this setting: ",
  "Impossible d’envoyer la demande : ": "Could not send request: ",
  "Impossible de traiter cette demande : ": "Could not process this request: ",
  "Impossible d’actualiser le nombre d’amis : ": "Could not refresh the friend count: ",
  "Impossible d’ouvrir cette discussion : ": "Could not open this chat: ",
  "Impossible de charger la liste d’amis : ": "Could not load your friends: ",
  "Nouvelle discussion": "New chat",
  "Choisir un ami": "Choose a friend",
  "Chargement de vos amis...": "Loading your friends...",
  "Ajoutez un ami pour commencer une discussion.": "Add a friend to start a chat.",
  "Rechercher un nom ou un mot-clé...": "Search by name or keyword...",
  "Aucune conversation ne correspond à votre recherche.": "No conversations match your search.",
  "Recherche dans les messages...": "Searching messages...",
  "Saisissez au moins 2 caractères pour chercher dans les messages.": "Enter at least 2 characters to search messages.",
  "Impossible de rechercher dans les messages : ": "Could not search messages: ",
  "Seuls les 6 premiers mots-clés sont recherchés.": "Only the first 6 keywords are searched.",
  "Aperçu du média": "Media preview",
  "Options du média": "Media options",
  "Plus d’options": "More options",
  "Ouvrir la photo partagée": "Open shared photo",
  "Ouvrir la vidéo partagée": "Open shared video",
  "Télécharger": "Download",
  "Téléchargement démarré.": "Download started.",
  "Partager": "Share",
  "Partage terminé.": "Sharing complete.",
  "Le lien partagé est temporaire (24 heures).": "The shared link is temporary (24 hours).",
  "Lien temporaire copié (valable 24 heures).": "Temporary link copied (valid for 24 hours).",
  "Le partage n’est pas pris en charge par ce navigateur.": "Sharing is not supported by this browser.",
  "Supprimer pour moi": "Delete for me",
  "Supprimer pour tous": "Delete for everyone",
  "Supprimer cette photo pour tout le monde ?": "Delete this photo for everyone?",
  "Supprimer cette vidéo pour tout le monde ?": "Delete this video for everyone?",
  "Ce média n’est plus disponible.": "This media is no longer available.",
  "Impossible de supprimer ce média : ": "Could not delete this media: ",
  "Impossible de masquer ce média : ": "Could not hide this media: ",
  "Impossible de télécharger ce média : ": "Could not download this media: ",
  "Impossible de partager ce média : ": "Could not share this media: ",
  "Le média a été supprimé de la conversation, mais son fichier n’a pas pu être effacé : ": "The media was removed from the conversation, but its file could not be deleted: ",
  "Ce média a été supprimé.": "This media was deleted.",
  "Un média a été supprimé": "A media item was deleted",
  "Joindre un média": "Attach media",
  "Ouvrir la caméra": "Open camera",
  "Caméra": "Camera",
  "Mode de capture": "Capture mode",
  "Photo": "Photo",
  "Vidéo": "Video",
  "Prendre une photo": "Take a photo",
  "Enregistrer la vidéo": "Record video",
  "Arrêter et envoyer": "Stop and send",
  "Les vidéos durent au maximum 60 secondes et ne peuvent pas dépasser 25 Mo.": "Videos may be up to 60 seconds and 25 MB.",
  "Enregistrement vidéo...": "Recording video...",
  "Préparation du média...": "Preparing media...",
  "Téléversement du média...": "Uploading media...",
  "Photo partagée": "Photo shared",
  "Vidéo partagée": "Video shared",
  "Média indisponible": "Media unavailable",
  "Impossible d’envoyer le média : ": "Could not send media: ",
  "Ce type de fichier n’est pas pris en charge.": "This file type is not supported.",
  "Le fichier est vide.": "The file is empty.",
  "Le fichier dépasse la limite de 25 Mo.": "The file exceeds the 25 MB limit.",
  "Votre navigateur ne prend pas en charge l’accès à la caméra.": "Your browser does not support camera access.",
  "Impossible d’accéder à la caméra : ": "Could not access the camera: ",
  "La caméra n’est pas prête.": "The camera is not ready.",
  "La photo n’a pas pu être créée.": "The photo could not be created.",
  "Le navigateur ne permet pas l’enregistrement vidéo.": "This browser does not support video recording.",
  "L’accès au microphone est nécessaire pour enregistrer une vidéo.": "Microphone access is required to record video.",
  "Impossible de charger le profil : ": "Could not load profile: ",
  "Message non envoyé : ": "Message not sent: ",
  "Impossible d’effacer votre position : ": "Could not clear your location: ",
  "Impossible de fermer la session : ": "Could not sign out: ",
  "Impossible de vérifier la session : ": "Could not check the session: ",
  "Impossible de charger votre profil : ": "Could not load your profile: ",
  "Téléphone": "Phone",
  "Email": "Email",
  "Adresse e-mail": "Email address",
  "Numéro de téléphone": "Phone number",
  "Bienvenue chez vous": "Welcome to your neighborhood",
  "Votre quartier vous attend.": "Your neighborhood is waiting.",
  "Créer un avatar": "Create an avatar",
  "Ajouter une photo de profil": "Add a profile photo",
  "Passer pour plus tard": "Skip for now",
  "Actualités": "News",
  "Actualités selon vos centres d’intérêt": "News based on your interests",
  "Les rubriques choisies dans votre profil sont actualisées automatiquement. Les articles expirent après 24 heures.": "Topics selected in your profile refresh automatically. Articles expire after 24 hours.",
  "Rechercher sur YouTube": "Search YouTube",
  "Lancer la recherche": "Search",
  "Rechercher": "Search",
  "Recherche YouTube en cours...": "Searching YouTube...",
  "Aucun résultat trouvé.": "No results found.",
  "Impossible de rechercher sur YouTube : ": "Could not search YouTube: ",
  "Lire la vidéo de": "Play video by",
  "J’aime sur YouTube": "YouTube likes",
  "Commentaires YouTube": "YouTube comments",
  "Afficher les commentaires YouTube": "Show YouTube comments",
  "Masqués": "Hidden",
  "Désactivés": "Disabled",
  "Chargement des commentaires YouTube...": "Loading YouTube comments...",
  "Aucun commentaire public disponible.": "No public comments available.",
  "Les commentaires sont désactivés pour cette vidéo.": "Comments are disabled for this video.",
  "Impossible de charger les commentaires YouTube : ": "Could not load YouTube comments: ",
  "Chargement des actualités...": "Loading news...",
  "Lire l’article": "Read article",
  "Publié": "Published",
  "Aucune actualité récente pour ces centres d’intérêt.": "No recent news for these interests.",
  "Les rubriques s’actualisent. Réessayez dans quelques secondes.": "Sections are updating. Please try again in a few seconds.",
  "Aucun article n’est disponible pour le moment.": "No articles are available right now.",
  "Aucun centre d’intérêt enregistré sur votre profil.": "No interests saved to your profile.",
  "Certaines rubriques n’ont pas pu être actualisées : ": "Some topics could not be refreshed: ",
  "Chargement de la suite...": "Loading more...",
  "Charger la suite": "Load more",
  "Réessayer": "Retry",
  "Fin du fil d’actualité.": "You’ve reached the end of your feed.",
  "Impossible de charger la suite : ": "Could not load more: ",
  "Impossible de charger les actualités : ": "Could not load news: ",
  "La fonction Supabase news-feed n’est pas déployée.": "The Supabase news-feed function is not deployed.",
  "Image indisponible": "Image unavailable",
  "Personnaliser": "Customize",
  "Autour": "Nearby",
  "Autour de vous": "People nearby",
  "Rayon 2 km": "2 km radius",
  "1,2 km": "1.2 km",
  "⌖ À moins de 500 m": "⌖ Within 500 m",
  "Lancer le scan": "Start scan",
  "Actualiser le scan": "Refresh scan",
  "Localisation en cours...": "Getting your location...",
  "Votre position apparaîtra ici après autorisation.": "Your location will appear here after you grant permission.",
  "Les profils affichés sont de vrais membres ayant activé la découverte. Votre position exacte n’est jamais montrée.": "Profiles shown are real members who enabled discovery. Your exact location is never shown.",
  "Activez la localisation pour rechercher des profils dans un rayon de 2 km.": "Enable location to find profiles within a 2 km radius.",
  "Rafraîchir la recherche lorsque votre position change": "Refresh the search when your location changes",
  "Inclure les profils proches de leur zone habituelle": "Include profiles near their usual area",
  "Ces profils ont choisi de partager une position approximative et peuvent être hors ligne.": "These profiles chose to share an approximate area and may be offline.",
  "Zone habituelle": "Usual area",
  "À proximité": "Nearby",
  "Ce profil peut être hors ligne.": "This profile may be offline.",
  "Votre demande sera visible à sa prochaine connexion.": "Your request will be visible the next time they sign in.",
  "Impossible d’actualiser votre position avant d’envoyer la demande : ": "Could not refresh your location before sending the request: ",
  "Environ": "About",
  "Partager ma zone habituelle": "Share my usual area",
  "À configurer chez vous. Votre position sera arrondie à environ 1 km et votre profil pourra apparaître près de cette zone même déconnecté. Réservé aux adultes. Pour la mettre à jour, désactivez puis réactivez ce réglage depuis chez vous.": "Set this while at home. Your location is rounded to about 1 km, and your profile may appear near this area while you are signed out. Adults only. To update it, turn this setting off and on again while at home.",
  "Confirmez-vous être actuellement chez vous ? Munu conservera uniquement une position approximative et votre profil pourra apparaître près de cette zone même lorsque vous êtes déconnecté. Vous pourrez désactiver ce partage à tout moment.": "Are you currently at home? Munu will store only an approximate location, and your profile may appear near this area while you are signed out. You can turn sharing off at any time.",
  "Chargement de votre réglage de zone habituelle...": "Loading your usual-area setting...",
  "Partagez uniquement une zone que vous acceptez de rendre visible.": "Share only an area you agree to make discoverable.",
  "Zone habituelle enregistrée. Votre profil peut apparaître près de cette zone même déconnecté.": "Usual area saved. Your profile may appear near it while you are signed out.",
  "Zone habituelle désactivée et supprimée.": "Usual-area sharing is off and the saved location was deleted.",
  "Enregistrement de votre zone habituelle...": "Saving your usual area...",
  "Suppression de votre zone habituelle...": "Removing your usual area...",
  "Impossible de vérifier le réglage de zone habituelle : ": "Could not check the usual-area setting: ",
  "Impossible d’enregistrer la zone habituelle : ": "Could not save the usual area: ",
  "Impossible de supprimer la zone habituelle : ": "Could not delete the usual area: ",
  "Impossible d’obtenir votre position pour la zone habituelle.": "Could not get your location for the usual area.",
  "L’accès à la localisation a été refusé. Autorisez-la dans les paramètres du navigateur puis réessayez.": "Location access was denied. Allow it in your browser settings, then try again.",
  "Votre position est actuellement indisponible. Vérifiez le signal GPS ou réseau.": "Your location is currently unavailable. Check your GPS or network signal.",
  "Le délai de localisation est dépassé. Réessayez.": "The location request timed out. Please try again.",
  "Impossible d’obtenir votre position. Réessayez.": "Could not get your location. Please try again.",
  "Votre position": "Your location",
  "Localisation en arrière-plan": "Background location sharing",
  "Partager votre position quand Munu est en arrière-plan. Le suivi s’arrête à la déconnexion.": "Share your location while Munu is in the background. Tracking stops when you sign out.",
  "Localisation en arrière-plan activée.": "Background location sharing is on.",
  "Le suivi en arrière-plan est désactivé.": "Background location sharing is off.",
  "Activez la localisation en arrière-plan dans les réglages pour rester visible dans le scan lorsque l’application est en arrière-plan.": "Enable background location in Settings to stay visible in nearby scans while the app is in the background.",
  "Sur le site, la localisation fonctionne tant que la page est ouverte. Le suivi en arrière-plan nécessite l’application mobile.": "On the website, location works while the page is open. Background tracking requires the mobile app.",
  "Munu utilise votre position pour le scan à proximité.": "Munu uses your location for nearby scans.",
  "Votre position est partagée pour le scan à proximité. Désactivez-la dans les réglages ou déconnectez-vous.": "Your location is shared for nearby scans. Turn it off in Settings or sign out.",
  "Une application native est nécessaire pour le suivi en arrière-plan. Sur le site, la localisation fonctionne tant que la page est ouverte.": "Background tracking requires the native app. On the website, location works while the page is open.",
  "La permission de localisation en arrière-plan a été refusée. Vérifiez les réglages de votre appareil.": "Background location permission was denied. Check your device settings.",
  "La permission des notifications est requise pour le suivi en arrière-plan sur Android.": "Notification permission is required for background location on Android.",
  "Le suivi en arrière-plan a rencontré une erreur : ": "Background location encountered an error: ",
  "Impossible de démarrer le suivi en arrière-plan : ": "Could not start background location: ",
  "Impossible d’arrêter le suivi en arrière-plan : ": "Could not stop background location: ",
  "Démo": "Demo",
  "Aucun profil trouvé dans ce rayon.": "No profiles found in this radius.",
  "Distance": "Distance",
  "Centres d’intérêt": "Interests",
  "Aucune biographie renseignée.": "No bio added.",
  "Chargement du profil...": "Loading profile...",
  "away": "away",
  "Envoyer un message": "Send a message",
  "Voir le profil de": "View profile of",
  "ans": "years old",
  "Notifications": "Notifications",
  "Demandes d’amis": "Friend requests",
  "Votre activité récente": "Your recent activity",
  "Options des notifications": "Notification options",
  "Effacer l’historique": "Clear history",
  "Effacer toutes les notifications ? Les messages et demandes d’amis ne seront pas supprimés.": "Clear all notifications? Messages and friend requests will not be deleted.",
  "Masquer cette notification de votre historique ? Le message ou la demande ne sera pas supprimé.": "Hide this notification from your history? The message or request will not be deleted.",
  "Demande d’ami acceptée": "Friend request accepted",
  "Demande d’ami refusée": "Friend request declined",
  "vous a envoyé une demande d’ami.": "sent you a friend request.",
  "a accepté votre demande d’ami.": "accepted your friend request.",
  "a refusé votre demande d’ami.": "declined your friend request.",
  "vous a envoyé un message.": "sent you a message.",
  "Ouvrir les messages": "Open messages",
  "Aucune notification pour le moment.": "No notifications yet.",
  "Chargement des notifications...": "Loading notifications...",
  "Impossible de charger les notifications : ": "Could not load notifications: ",
  "Le service de notifications a renvoyé une réponse invalide.": "The notification service returned an invalid response.",
  "Le service de notifications a renvoyé un curseur invalide.": "The notification service returned an invalid cursor.",
  "Impossible de supprimer la notification : ": "Could not delete notification: ",
  "Impossible d’effacer les notifications : ": "Could not clear notifications: ",
  "Notification introuvable.": "Notification not found.",
  "Paramètres des notifications": "Notification settings",
  "Configurez le son des alertes quand Munu est ouvert et les notifications du navigateur en arrière-plan.": "Configure alert sounds while Munu is open and browser notifications in the background.",
  "Notifications du navigateur": "Browser notifications",
  "Son des notifications": "Notification sound",
  "Sonnerie": "Tone",
  "Choisissez le son de vos alertes.": "Choose the sound for your alerts.",
  "Carillon": "Chime",
  "Doux": "Soft",
  "Clair": "Bright",
  "Double": "Double",
  "Jouer un son bref pour les nouveaux messages et demandes d’amis quand Munu est ouvert.": "Play a short sound for new messages and friend requests while Munu is open.",
  "Afficher les alertes système quand Munu est en arrière-plan.": "Show system alerts when Munu is in the background.",
  "Tester le son": "Test sound",
  "Autoriser les notifications": "Allow notifications",
  "Cliquez pour demander l’autorisation au navigateur.": "Click to request permission from your browser.",
  "Notifications autorisées.": "Notifications are allowed.",
  "Notifications déjà autorisées": "Notifications already allowed",
  "Les notifications sont bloquées dans les paramètres de votre navigateur.": "Notifications are blocked in your browser settings.",
  "Autorisation bloquée dans le navigateur": "Permission blocked in your browser",
  "Ce navigateur ne prend pas en charge les notifications système.": "This browser does not support system notifications.",
  "Navigateur incompatible": "Unsupported browser",
  "Ouvre Munu en HTTPS (ou sur localhost) pour autoriser les notifications.": "Open Munu over HTTPS (or localhost) to allow notifications.",
  "Connexion sécurisée requise": "Secure connection required",
  "Activer les alertes": "Enable alerts",
  "Recevoir une alerte pour les nouvelles demandes d’amis.": "Get an alert for new friend requests.",
  "Recevoir une alerte pour les nouveaux messages.": "Get an alert for new messages.",
  "Munu doit rester ouvert pour recevoir ces alertes.": "Munu must remain open to receive these alerts.",
  "Nouvelle demande d’ami": "New friend request",
  "Vous avez reçu une nouvelle demande d’ami.": "You received a new friend request.",
  "Nouveau message": "New message",
  "Vous avez reçu un nouveau message.": "You received a new message.",
  "Accepter": "Accept",
  "Ajouter": "Add friend",
  "Demande envoyée": "Request sent",
  "Aucune publication pour le moment.": "No posts yet.",
  "Aucune photo publiée pour le moment.": "No photos posted yet.",
  "Chargement des photos...": "Loading photos...",
  "Publier une photo": "Post a photo",
  "Ajouter une photo": "Add a photo",
  "Choisir une image": "Choose an image",
  "Votre photo sera publiée sur votre profil.": "Your photo will be posted to your profile.",
  "Légende facultative...": "Add a caption (optional)...",
  "La photo doit faire 5 Mo maximum.": "The photo must be 5 MB or smaller.",
  "Formats acceptés : JPG, PNG ou WebP.": "Accepted formats: JPG, PNG or WebP.",
  "Impossible de publier la photo : ": "Could not post photo: ",
  "Impossible de charger les photos : ": "Could not load photos: ",
  "Chargement de vos photos...": "Loading your photos...",
  "Publication photo": "Photo post",
  "Photo publiée": "Photo posted",
  "Chargement des discussions...": "Loading chats...",
  "Chargement des messages...": "Loading messages...",
  "Vos discussions avec vos amis apparaîtront ici.": "Your chats with friends will appear here.",
  "Démarrer la conversation": "Start the conversation",
  "Se déconnecter": "Sign out",
  "Fermer cette session Munu": "End this Munu session",
  "Écrire un message...": "Write a message...",
  "Envoyer": "Send",
  "Messages privés": "Private messages",
  "Aucun message. Envoyez le premier !": "No messages yet. Send the first one!",
  "Ajoutez un ami et acceptez sa demande pour commencer à discuter.": "Add a friend and accept their request to start chatting.",
  "2 nouvelles": "2 new",
  "a aimé votre réel": "liked your reel",
  "est passé à moins de 500 m": "came within 500 m",
  "Voir": "View",
  "Les Réels": "Reels",
  "Réels": "Reels",
  "Profil": "Profile",
  "Messagerie": "Messages",
  "Publications": "Posts",
  "Photo de profil": "Profile photo",
  "Publications du profil": "Profile posts",
  "Vos amis": "Your friends",
  "Mes amis": "My friends",
  "Voir mes amis": "View my friends",
  "Retour au profil": "Back to profile",
  "Chargement de vos amis...": "Loading your friends...",
  "Aucun ami pour le moment.": "No friends yet.",
  "Impossible de charger les photos de vos amis : ": "Could not load your friends’ photos: ",
  "Impossible de modifier le j’aime sur cette photo : ": "Could not update the like on this photo: ",
  "Impossible de charger vos amis : ": "Could not load your friends: ",
  "Nom du compte": "Account name",
  "E-mail ou numéro du compte": "Account email or phone",
  "Non renseigné": "Not provided",
  "Mon compte": "My account",
  "Voir les informations du compte": "View account information",
  "Retour aux paramètres": "Back to settings",
  "Modifier la photo de profil": "Edit profile photo",
  "Adresse e-mail ou numéro utilisé pour se connecter.": "Email address or phone number used to sign in.",
  "Le mot de passe actuel ne peut pas être affiché. Vous pouvez toutefois le modifier ici.": "Your current password cannot be displayed. You can change it here.",
  "Modifier mon mot de passe": "Change my password",
  "Nouveau mot de passe": "New password",
  "Confirmer le nouveau mot de passe": "Confirm new password",
  "Mettre à jour le mot de passe": "Update password",
  "Enregistrement...": "Saving...",
  "Votre mot de passe a été modifié.": "Your password has been updated.",
  "Impossible de modifier le mot de passe : ": "Could not update your password: ",
  "Membre": "Member",
  "Il y a 2 h": "2 hours ago",
  "Il y a 5 h": "5 hours ago",
  "Votre profil": "Your profile",
  "publications": "posts",
  "amis": "friends",
  "Modifier le profil": "Edit profile",
  "Modifier": "Edit",
  "Paramètres": "Settings",
  "Fermer": "Close",
  "Mes réels": "My reels",
  "Apparence": "Appearance",
  "Paramètres du profil": "Profile settings",
  "Choisir les alertes du navigateur": "Choose browser alerts",
  "Enregistrer les modifications": "Save changes",
  "Importer une image ou choisir un avatar": "Upload an image or choose an avatar",
  "Visibilité du profil": "Profile visibility",
  "Choisissez qui peut voir votre profil": "Choose who can see your profile",
  "Scan automatique": "Automatic nearby scan",
  "Être averti des profils à proximité": "Get notified about nearby profiles",
  "Messages": "Messages",
  "Autoriser les demandes de message": "Allow message requests",
  "Apparence et thème": "Appearance and theme",
  "Choisir le thème de l’application": "Choose the app theme",
  "Discussions": "Chats",
  "Personnaliser le fond d’écran de chaque discussion": "Customize each chat’s wallpaper",
  "À propos de Munu": "About Munu",
  "Version, mentions légales et confidentialité": "Version, legal information and privacy",
  "Munu — Rencontrez de vraies personnes autour de vous, partagez et échangez en toute simplicité.": "Munu — Meet real people around you, share and connect with ease.",
  "Conçu et développé par :": "Designed and developed by:",
  "À Pointe-Noire, République du Congo": "Pointe-Noire, Republic of the Congo",
  "E-mail de contact et support :": "Contact and support email:",
  "Mentions légales": "Legal information",
  "Éditeur :": "Publisher:",
  "Munu, conçu et développé par ANTONIO Brando Daryl, à Pointe-Noire, République du Congo.": "Munu, designed and developed by ANTONIO Brando Daryl, in Pointe-Noire, Republic of the Congo.",
  "Contact :": "Contact:",
  "Hébergement :": "Hosting:",
  "l’hébergeur n’est pas défini dans cette maquette et devra être renseigné avant sa mise en ligne publique.": "no hosting provider has been selected for this prototype. The provider must be identified before public release.",
  "Propriété intellectuelle :": "Intellectual property:",
  "les éléments propres à Munu sont protégés. Les contenus tiers restent soumis à leurs licences respectives.": "Munu’s original materials are protected. Third-party content remains subject to its respective licenses.",
  "Conditions d’utilisation": "Terms of use",
  "Âge minimum :": "Minimum age:",
  "l’inscription est réservée aux personnes âgées d’au moins 15 ans. En créant un compte, l’utilisateur confirme que sa date de naissance est exacte.": "registration is for people aged 15 or older. By creating an account, users confirm that their date of birth is accurate.",
  "Les membres de moins de 18 ans peuvent choisir une visibilité limitée aux autres mineurs ou ouverte à tous. Chacun doit respecter ce choix et ne pas chercher à contourner les protections d’âge.": "Members under 18 can limit profile visibility to other minors or make it visible to everyone. Everyone must respect this choice and must not try to bypass age protections.",
  "Respecter les autres : harcèlement, menaces, discrimination, usurpation d’identité et contenus illégaux sont interdits.": "Respect others: harassment, threats, discrimination, impersonation and illegal content are prohibited.",
  "Ne publier que des photos, vidéos et informations que l’on est autorisé à partager; respecter la vie privée et le consentement des personnes représentées.": "Only post photos, videos and information you are authorized to share; respect the privacy and consent of anyone depicted.",
  "Ne pas publier son adresse exacte, ses coordonnées sensibles ou celles d’une autre personne.": "Do not post your exact address, sensitive contact details or someone else’s personal information.",
  "Utiliser les outils de signalement et contacter le support en cas de problème.": "Use the reporting tools and contact support if there is a problem.",
  "Munu peut retirer un contenu ou suspendre un accès en cas d’abus, sous réserve des règles applicables. Ces conditions devront être adaptées au service final et à son droit applicable.": "Munu may remove content or suspend access in cases of abuse, subject to applicable rules. These terms must be adapted to the final service and applicable law.",
  "Politique de confidentialité": "Privacy policy",
  "Données concernées :": "Data we may process:",
  "selon les fonctions activées, Munu peut traiter le prénom, le genre, la date de naissance, les centres d’intérêt, les coordonnées de compte, la photo ou l’avatar, les publications, les messages, les préférences et la position nécessaire à la recherche de proximité.": "Depending on enabled features, Munu may process your first name, gender, date of birth, interests, account contact details, photo or avatar, posts, messages, preferences and location needed for nearby discovery.",
  "Utilisation :": "Use:",
  "ces données servent à créer et afficher le profil, proposer des personnes dans un rayon pouvant aller jusqu’à 2 km, permettre les échanges, gérer les préférences et protéger la communauté. La géolocalisation doit être demandée avec autorisation; la position exacte ne doit pas être affichée publiquement.": "This data is used to create and display profiles, suggest people within a radius of up to 2 km, enable communication, manage preferences and protect the community. Location access must be requested with permission; your exact location must not be shown publicly.",
  "Mineurs :": "Minors:",
  "l’âge minimum est de 15 ans. Les paramètres de visibilité des 15–17 ans doivent être respectés. Munu ne doit pas utiliser leurs données à des fins de publicité ciblée.": "The minimum age is 15. Visibility settings for users aged 15–17 must be respected. Munu must not use their data for targeted advertising.",
  "Durée et droits :": "Retention and your rights:",
  "dans le service final, les données ne devraient être conservées que le temps nécessaire, puis supprimées selon les obligations applicables. Pour demander l’accès, la rectification ou la suppression de données, ou retirer un consentement, écrivez à": "In the final service, data should be kept only as long as necessary and then deleted in line with applicable obligations. To request access, correction or deletion of data, or withdraw consent, email",
  "Données et stockage :": "Data and storage:",
  "Dans l’application mobile, si vous activez explicitement la localisation en arrière-plan dans les réglages, Munu peut mettre à jour votre position lorsque l’application est en arrière-plan. Le suivi s’arrête à la déconnexion et dépend des autorisations, de la batterie, du GPS et du réseau; le système peut le suspendre.": "In the mobile app, if you explicitly enable background location in Settings, Munu may update your location while the app is in the background. Tracking stops when you sign out and depends on permissions, battery, GPS and network; the operating system may suspend it.",
  "les comptes, profils, relations d’amitié et messages sont enregistrés dans le projet Supabase associé à Munu. Les photos publiées et vidéos sont conservées dans un stockage privé et supprimées automatiquement 24 heures après leur téléversement; les publications et les liens vers les médias sont également supprimés. Les photos de profil ne sont pas concernées par cette suppression automatique. Les notes vocales des discussions sont stockées dans un espace privé et accessibles uniquement aux membres de la conversation. Si vous autorisez la géolocalisation, vos coordonnées de scan en temps réel sont traitées pour la découverte à proximité; elles ne sont jamais affichées aux autres membres, sont supprimées à la déconnexion et celles de plus de 10 minutes sont nettoyées automatiquement. Si vous activez le partage facultatif de votre zone habituelle (réservé aux adultes), une position approximative est conservée après la déconnexion jusqu’à la désactivation du partage. Elle est présentée comme une zone habituelle, jamais comme une présence actuelle. Pour une zone habituelle, les autres membres ne reçoivent qu’une distance approximative. La région d’hébergement dépend de la configuration du projet Supabase. Les images et polices chargées depuis d’autres services peuvent transmettre des données techniques à ces services.": "Accounts, profiles, friendships and messages are stored in the Supabase project associated with Munu. Published photos and videos are stored privately and automatically deleted 24 hours after upload; posts and links to the media are also removed. Profile photos are not covered by this automatic deletion. Voice notes in chats are stored privately and accessible only to members of that conversation. If you allow location access, your real-time scan coordinates are processed for nearby discovery and are never shown to other members; they are deleted when you sign out, and coordinates older than 10 minutes are automatically purged. If you opt in to sharing your usual area (adults only), an approximate location is retained after sign-out until you turn sharing off. It is presented as a usual area, never as a current presence. For a usual area, other members receive only an approximate distance. The hosting region depends on the Supabase project configuration. Images and fonts loaded from other services may send technical data to those services.",
  "Actualités :": "News:",
  "les titres, extraits et liens d’images d’actualité sont mis en cache dans Supabase pendant 24 heures puis supprimés automatiquement. Les centres d’intérêt et la langue choisie sont transmis à GNews, RFI et YouTube via Supabase pour rechercher ces contenus. Les termes saisis dans la recherche YouTube sont également transmis à YouTube via Supabase; aucun identifiant de compte, message ou position n’est inclus dans ces requêtes. Les images et extraits sont fournis par les éditeurs.": "News headlines, excerpts and images are cached in Supabase for 24 hours and then automatically deleted. Selected interests and language are sent to GNews, RFI and YouTube through Supabase to find content. Search terms entered in YouTube search are also sent to YouTube through Supabase; account identifiers, messages and location are not included in these requests. Images and excerpts are provided by publishers.",
  "Ces informations sont un projet indicatif, pas un avis juridique. Avant le lancement, il faudra les faire vérifier et compléter notamment avec l’entité éditrice officielle, l’hébergeur, les durées de conservation et les traitements réellement mis en place.": "This information is a draft, not legal advice. Before launch, it must be reviewed and completed with the official publisher, hosting provider, retention periods and actual data processing activities.",
  "© 2026 Munu app. Tous droits réservés.": "© 2026 Munu app. All rights reserved.",
  "Choisissez un fond d’écran différent pour chaque conversation.": "Choose a different wallpaper for each chat.",
  "Classique": "Classic",
  "Munu Sauge": "Munu Sage",
  "Munu Lavande": "Munu Lavender",
  "Munu Pêche": "Munu Peach",
  "Munu Ciel": "Munu Sky",
  "Thème de la discussion": "Chat theme",
  "Choisir un thème pour cette discussion.": "Choose a theme for this chat.",
  "Afficher le profil": "View profile",
  "Plus d’options": "More options",
  "Messages non lus : ": "Unread messages: ",
  "Note vocale": "Voice note",
  "L’enregistrement audio est vide.": "The audio recording is empty.",
  "Enregistrer une note vocale": "Record a voice note",
  "Arrêter et envoyer la note vocale": "Stop and send voice note",
  "Enregistrement…": "Recording…",
  "Téléversement de la note vocale...": "Uploading voice note...",
  "Note vocale indisponible": "Voice note unavailable",
  "Votre navigateur ne prend pas en charge l’enregistrement audio.": "Your browser does not support audio recording.",
  "Impossible d’accéder au microphone : ": "Could not access the microphone: ",
  "Impossible d’envoyer la note vocale : ": "Could not send voice note: ",
  "Impossible de marquer cette discussion comme lue : ": "Could not mark this chat as read: ",
  "À proximité · en ligne": "Nearby · online",
  "Fond d’écran": "Wallpaper",
  "Aujourd’hui": "Today",
  "Salut ! Tu es disponible aujourd’hui ?": "Hey! Are you free today?",
  "Oui, avec plaisir !": "Yes, sounds good!",
  "On se retrouve près du parc ?": "Shall we meet near the park?",
  "En ligne": "Online",
  "Clair": "Light",
  "Sombre": "Dark",
  "Personnalisez l’apparence de Munu sur cet appareil.": "Customize how Munu looks on this device.",
  "Photo de": "Photo of",
  "Choisir un avatar": "Choose an avatar",
  "Aperçu de la photo de profil": "Profile photo preview",
  "Importer une image": "Upload an image",
  "Images JPG, PNG ou autre format image (5 Mo maximum).": "JPG, PNG or other image formats (5 MB maximum).",
  "Choisissez un fichier image valide.": "Please choose a valid image file.",
  "L’image doit faire 5 Mo maximum.": "The image must be 5 MB or smaller.",
  "Impossible de lire cette image. Réessayez.": "Unable to read this image. Please try again.",
  "Importez une image avant d’enregistrer.": "Upload an image before saving.",
  "Choisissez une langue pour Munu.": "Choose a language for Munu.",
  "Vous pourrez la modifier plus tard dans les paramètres.": "You can change it later in Settings.",
  "Choisissez votre langue": "Choose your language",
  "Continuer en français": "Continue in French",
  "Continue in English": "Continue in English",
  "Langue": "Language",
  "Langue d’utilisation": "App language",
  "Choisir la langue d’utilisation de l’application": "Choose the language used in the app",
  "Anglais": "English",
  "Fond : Classique": "Wallpaper: Classic",
  "Fond : Munu Sauge": "Wallpaper: Munu Sage",
  "Fond : Munu Lavande": "Wallpaper: Munu Lavender",
  "Fond : Munu Pêche": "Wallpaper: Munu Peach",
  "Fond : Munu Ciel": "Wallpaper: Munu Sky",
  "Curieuse du quartier · toujours partante pour découvrir une bonne adresse 🌿": "Curious about the neighborhood · always up for discovering a new spot 🌿",
  "Vos amis acceptés peuvent voir vos réels.": "Only your accepted friends can see your reels.",
  "Publier un réel": "Post a reel",
  "Ajouter une vidéo": "Add a video",
  "Changer la vidéo": "Change video",
  "Aucune vidéo sélectionnée": "No video selected",
  "Ajoutez une vidéo MP4 ou WebM jusqu’à 50 Mo. Maximum 60 secondes.": "Upload an MP4 or WebM video up to 50 MB. Maximum 60 seconds.",
  "Ajouter une légende...": "Add a caption...",
  "Partager le réel": "Share reel",
  "Chargement des réels...": "Loading reels...",
  "Chargement des commentaires...": "Loading comments...",
  "Aucun réel de vos amis pour le moment.": "No reels from your friends yet.",
  "Vous n’avez publié aucun réel pour le moment.": "You haven’t posted any reels yet.",
  "Chargement de vos réels...": "Loading your reels...",
  "Publication en cours...": "Posting...",
  "Impossible de charger les réels : ": "Could not load reels: ",
  "Impossible de charger les commentaires : ": "Could not load comments: ",
  "Impossible de publier ce réel : ": "Could not post this reel: ",
  "Impossible de modifier le j’aime : ": "Could not update the like: ",
  "Impossible d’ajouter le commentaire : ": "Could not add the comment: ",
  "Impossible de charger les interactions des actualités : ": "Could not load news interactions: ",
  "Impossible de modifier le j’aime sur cette actualité : ": "Could not update this news like: ",
  "Impossible de charger les commentaires de cette actualité : ": "Could not load comments for this news article: ",
  "Formats acceptés : MP4 ou WebM.": "Accepted formats: MP4 or WebM.",
  "La vidéo doit faire 50 Mo maximum.": "The video must be 50 MB or smaller.",
  "La vidéo doit durer entre 1 et 60 secondes.": "The video must be between 1 and 60 seconds.",
  "Impossible de lire la durée de cette vidéo.": "Could not read the video duration.",
  "Votre navigateur ne prend pas en charge les téléversements sécurisés.": "Your browser does not support secure uploads.",
  "J’aime": "Like",
  "Retirer le j’aime": "Unlike",
  "Commenter": "Comment",
  "Écrire un commentaire...": "Write a comment...",
  "Aucun commentaire pour le moment.": "No comments yet.",
  "Publier": "Post",
  "Vos photos publiées et vos réels seront automatiquement supprimés du serveur après 24 heures.": "Your posted photos and reels will be automatically deleted from the server after 24 hours.",
  "Options de la publication": "Post options",
  "Options du réel": "Reel options",
  "Supprimer": "Delete",
  "Supprimer cette publication ? Cette action est irréversible.": "Delete this post? This cannot be undone.",
  "Suppression en cours...": "Deleting...",
  "Publication introuvable.": "Post not found.",
  "Cette publication a déjà été supprimée.": "This post has already been deleted.",
  "Impossible de supprimer la photo : ": "Could not delete the photo: ",
  "Impossible de supprimer le réel : ": "Could not delete the reel: "
};

function translateText(value) {
  if (state.language !== "en") return value;
  if (englishText[value]) return englishText[value];
  const dynamicTranslations = [
    [/^Entrez (.+)\.$/, "Enter $1."],
    [/^(.+), (\d+) ans$/, "$1, $2 years old"],
    [/^Il y a (\d+) h$/, "$1 hours ago"],
    [/^À moins de (\d+) m$/, "Within $1 m"],
    [/^Publication (\d+) de (.+)$/, "Post $1 by $2"],
    [/^Ouvrir la discussion avec (.+)$/, "Open chat with $1"],
    [/^Choisir le fond d’écran de la discussion avec (.+)$/, "Choose the chat wallpaper for $1"],
    [/^Photo de (.+)$/, "Photo of $1"],
    [/^Fond : (.+)$/, "Wallpaper: $1"]
  ];
  for (const [pattern, replacement] of dynamicTranslations) {
    if (pattern.test(value)) return value.replace(pattern, replacement);
  }
  return value;
}

function showMediaExpiryNotice() {
  if (!mediaExpiryToast) {
    mediaExpiryToast = document.createElement("div");
    mediaExpiryToast.className = "media-expiry-toast";
    mediaExpiryToast.setAttribute("role", "status");
    mediaExpiryToast.setAttribute("aria-live", "polite");
    document.body.appendChild(mediaExpiryToast);
  }
  mediaExpiryToast.textContent = translateText("Vos photos publiées et vos réels seront automatiquement supprimés du serveur après 24 heures.");
  mediaExpiryToast.classList.add("visible");
  if (mediaExpiryToastTimer) window.clearTimeout(mediaExpiryToastTimer);
  mediaExpiryToastTimer = window.setTimeout(() => {
    if (mediaExpiryToast) mediaExpiryToast.classList.remove("visible");
    mediaExpiryToastTimer = null;
  }, 4000);
}

function closeMediaMenus(container) {
  container.querySelectorAll(".media-more-menu").forEach(menu => {
    menu.hidden = true;
    const button = menu.parentElement.querySelector(".media-more-btn");
    if (button) button.setAttribute("aria-expanded", "false");
  });
}

function bindMediaOverflowMenus(container) {
  container.querySelectorAll(".media-more-btn").forEach(button => {
    button.onclick = event => {
      event.stopPropagation();
      const menu = button.parentElement.querySelector(".media-more-menu");
      const shouldOpen = menu.hidden;
      closeMediaMenus(container);
      menu.hidden = !shouldOpen;
      button.setAttribute("aria-expanded", String(shouldOpen));
    };
  });
  container.querySelectorAll(".media-delete-btn").forEach(button => {
    button.onclick = async event => {
      event.stopPropagation();
      const media = button.closest("[data-media-kind]");
      if (!media || !window.confirm(translateText("Supprimer cette publication ? Cette action est irréversible."))) return;
      const mediaKind = media.dataset.mediaKind;
      const mediaId = media.dataset.mediaId;
      const status = media.querySelector(".media-delete-status, .reel-card-status");
      const originalLabel = button.textContent;
      button.disabled = true;
      button.textContent = translateText("Suppression en cours...");
      closeMediaMenus(container);
      if (status) status.textContent = "";
      try {
        await deleteOwnMedia(mediaKind, mediaId, button);
      } catch (error) {
        if (status) {
          status.textContent = translateText(mediaKind === "photo" ? "Impossible de supprimer la photo : " : "Impossible de supprimer le réel : ") + error.message;
        }
        button.disabled = false;
        button.textContent = originalLabel;
      }
    };
  });
  container.onclick = event => {
    if (!event.target.closest(".media-more-wrap")) closeMediaMenus(container);
  };
}

async function deleteOwnMedia(mediaKind, mediaId, actionButton) {
  if (!supabaseClient || !state.user) throw new Error("Vous devez être connecté à Munu.");
  if (mediaKind === "photo") {
    const post = state.profilePosts.find(item => item.id === mediaId);
    if (!post) throw new Error(translateText("Publication introuvable."));
    const { error: storageError } = await supabaseClient.storage
      .from("munu-photo-posts")
      .remove([post.image_path]);
    if (storageError) throw storageError;
    const { data, error } = await supabaseClient
      .from("photo_posts")
      .delete()
      .eq("id", mediaId)
      .eq("user_id", state.user.id)
      .select("id");
    if (error) throw error;
    if (!data || !data.length) throw new Error(translateText("Cette publication a déjà été supprimée."));
    state.profilePosts = state.profilePosts.filter(item => item.id !== mediaId);
    const profileContent = actionButton.closest("#profile-content");
    if (profileContent) renderProfileContent(profileContent);
    const postCount = document.querySelector(".profile-post-count");
    if (postCount) postCount.textContent = String(state.profilePosts.length);
    return;
  }

  if (mediaKind !== "reel") throw new Error(translateText("Publication introuvable."));
  const reel = state.profileReels.find(item => item.reel_id === mediaId);
  const card = actionButton.closest(".reel-card");
  const videoPath = reel && reel.video_path ? reel.video_path : card && card.dataset.videoPath;
  if (!videoPath) throw new Error(translateText("Publication introuvable."));
  const { error: storageError } = await supabaseClient.storage
    .from("munu-reels")
    .remove([videoPath]);
  if (storageError) throw storageError;
  const { data, error } = await supabaseClient
    .from("reels")
    .delete()
    .eq("id", mediaId)
    .eq("user_id", state.user.id)
    .select("id");
  if (error) throw error;
  if (!data || !data.length) throw new Error(translateText("Cette publication a déjà été supprimée."));
  state.profileReels = state.profileReels.filter(item => item.reel_id !== mediaId);
  const profileContent = actionButton.closest("#profile-content");
  if (profileContent) renderProfileContent(profileContent);
  else if (card) card.remove();
}

function translateDom(root) {
  if (state.language !== "en") return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = node.nodeValue;
    const content = text.trim();
    if (content) node.nodeValue = text.replace(content, translateText(content));
  }
  [root, ...root.querySelectorAll("*")].forEach(element => {
    ["aria-label", "placeholder", "title", "alt"].forEach(attribute => {
      const value = element.getAttribute(attribute);
      if (value) element.setAttribute(attribute, translateText(value));
    });
  });
}

function icon(name, size = 22) {
  const paths = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4"/>',
    trash: '<path d="M3 6h18m-2 0-.9 14H5.9L5 6m4 0V4h6v2m-5 4v6m4-6v6"/>',
    play: '<path d="m7 4 14 8-14 8V4Z"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    reels: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="m10 8 6 4-6 4zM4 8h16M8 3l3 5m5-5 3 5"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    plane: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    paperclip: '<path d="m21.4 11.1-8.5 8.5a5 5 0 0 1-7.1-7.1l9.2-9.2a3.5 3.5 0 0 1 4.9 4.9l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
    camera: '<path d="M14 4h-4L8 6H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',
    more: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z"/>',
    grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1-.1 1.9Z"/>'
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

function escapeHTML(value) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function brandMarkup() {
  return `<div class="brand"><div class="brand-mark"><img src="image_89973a80.png" alt=""></div><div class="brand-name">Munu</div></div>`;
}

const avatar = (seed, bg = "d9e7db") =>
  `https://api.dicebear.com/9.x/adventurer-neutral/svg?seed=${encodeURIComponent(seed)}&backgroundColor=${bg}`;

function profilePhoto(seed = state.profileSeed, bg = "d7ef75") {
  return state.profilePhotoType === "image" && state.profileImageData
    ? state.profileImageData
    : avatar(seed, bg);
}

const people = [
  { name: "Maya", age: 24, seed: "Maya", bg: "e4c1ad", east: 260, north: 320 },
  { name: "Jules", age: 27, seed: "Jules", bg: "b8d9c3", east: -430, north: 520 },
  { name: "Nora", age: 21, seed: "Nora", bg: "ddd1ee", east: 620, north: -980 },
  { name: "Sacha", age: 29, seed: "Sacha", bg: "c9dceb", east: -650, north: -320 }
];

const wallpaperOptions = [
  { id: "classic", name: "Classique" },
  { id: "munu-sage", name: "Munu Sauge" },
  { id: "munu-lavender", name: "Munu Lavande" },
  { id: "munu-peach", name: "Munu Pêche" },
  { id: "munu-sky", name: "Munu Ciel" }
];

function shell(content, extra = "") {
  app.innerHTML = `<div class="phone-shell ${extra}">${content}</div>`;
  translateDom(app);
  window.scrollTo(0, 0);
}

function landing() {
  if (state.newsRefreshTimer) {
    clearTimeout(state.newsRefreshTimer);
    state.newsRefreshTimer = null;
  }
  shell(`
    <main class="landing">
      <header>${brandMarkup()}</header>
      <div class="landing-art">
        <div class="orbit"></div>
        <div class="main-avatar"><img src="${avatar("Lina", "d7ef75")}" alt="Avatar"></div>
        <div class="distance-pill">● À moins de 2 km</div>
      </div>
      <h1>Rencontrez près de chez vous.</h1>
      <p>Découvrez les personnes, les idées et les moments qui vous entourent.</p>
      <div class="landing-actions">
        <button class="primary-btn" id="start">Créer mon profil</button>
        <button class="login-link" id="login">J'ai déjà un compte</button>
      </div>
    </main>
  `);
  document.querySelector("#start").onclick = signup;
  document.querySelector("#login").onclick = loginScreen;
  if (state.languagePromptPending) openLanguageSettings(true);
}

function onboardingHeader(step, title, subtitle, body) {
  shell(`
    <main class="onboarding">
      <div class="top-row">
        <button class="icon-btn" id="back" aria-label="Retour">‹</button>
        <span class="step-count">${step} / 3</span>
      </div>
      <div class="progress"><div style="width:${step * 100 / 3}%"></div></div>
      <h2>${title}</h2>
      <p class="subtitle">${subtitle}</p>
      ${body}
    </main>
  `);
  document.querySelector("#back").onclick = () => {
    if (state.isLogin) {
      state.isLogin = false;
      state.authError = "";
      return landing();
    }
    if (step === 1) return landing();
    state.step--;
    renderStep();
  };
}

function renderStep() {
  const step = state.step;
  if (step === 1) signup();
  if (step === 2) interests();
  if (step === 3) auth();
  if (step === 5) welcome();
}

function loginScreen() {
  state.isLogin = true;
  state.auth = "Email";
  auth();
}

function signup() {
  state.isLogin = false;
  state.step = 1;
  onboardingHeader(1, "Parlez-nous de vous", "Quelques informations pour personnaliser votre expérience.", `
    <div class="form-stack">
      <div class="field"><label>Prénom</label><input id="firstname" maxlength="20" placeholder="Votre prénom"></div>
      <div class="field"><label>Genre</label><div class="gender-row">
        <button class="choice" data-gender="Femme">Femme</button>
        <button class="choice" data-gender="Homme">Homme</button>
        <button class="choice" data-gender="Autre">Autre</button>
      </div></div>
      <div class="field"><label>Date de naissance</label><input id="birth" type="date"></div>
      <div id="minorArea"></div>
    </div>
    <div class="bottom-action"><button class="primary-btn" id="next">Continuer</button></div>
  `);
  document.querySelectorAll(".choice").forEach(btn => btn.onclick = () => {
    document.querySelectorAll(".choice").forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
    state.gender = btn.dataset.gender;
  });
  document.querySelector("#birth").onchange = (event) => {
    state.birth = event.target.value;
    const age = getAge(event.target.value);
    state.visibility = age >= 15 && age < 18 ? "Moins de 18 ans" : "Tous";
    const area = document.querySelector("#minorArea");
    area.innerHTML = age >= 15 && age < 18 ? `
      <div class="minor-card">
        <strong>Qui peut voir votre profil ?</strong>
        <div class="gender-row">
          <button class="choice selected" data-visible="Moins de 18 ans">- 18 ans</button>
          <button class="choice" data-visible="Tous">Tout le monde</button>
        </div>
      </div>` : "";
    translateDom(area);
    area.querySelectorAll(".choice").forEach(btn => btn.onclick = () => {
      area.querySelectorAll(".choice").forEach(b => b.classList.remove("selected"));
      btn.classList.add("selected");
      state.visibility = btn.dataset.visible;
    });
  };
  document.querySelector("#next").onclick = () => {
    const name = document.querySelector("#firstname").value.trim();
    if (!name || !state.gender || !state.birth) return alert(translateText("Complétez votre prénom, genre et date de naissance."));
    const age = getAge(state.birth);
    if (age < 15) return alert(translateText("Vous devez avoir au moins 15 ans pour rejoindre Munu."));
    state.profileName = name;
    interests();
  };
}

function getAge(birth) {
  if (!birth) return 0;
  const today = new Date();
  const date = new Date(birth);
  let age = today.getFullYear() - date.getFullYear();
  const m = today.getMonth() - date.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < date.getDate())) age--;
  return age;
}

function interests() {
  state.step = 2;
  const options = [
    ["Musique","🎵"],["Voyage","✈️"],["Cuisine","🍜"],["Sport","🏀"],
    ["Cinéma","🎬"],["Nature","🌿"],["Lecture","📚"],["Art","🎨"],
    ["Jeux","🎮"],["Mode","👟"]
  ];
  onboardingHeader(2, "Vos centres d'intérêt", "Choisissez au moins 3 thèmes qui vous ressemblent.", `
    <div class="interest-grid">${options.map(([name, emoji]) => `
      <button class="interest-chip ${state.interests.includes(name) ? "selected" : ""}" data-interest="${name}">
        <span class="emoji">${emoji}</span><span>${name}</span>
      </button>`).join("")}</div>
    <div class="bottom-action"><button class="primary-btn" id="next">Confirmer mes choix</button></div>
  `);
  document.querySelectorAll(".interest-chip").forEach(btn => btn.onclick = () => {
    const name = btn.dataset.interest;
    btn.classList.toggle("selected");
    state.interests = state.interests.includes(name) ? state.interests.filter(i => i !== name) : [...state.interests, name];
  });
  document.querySelector("#next").onclick = () => {
    if (state.interests.length < 3) return alert(translateText("Sélectionnez au moins 3 centres d'intérêt."));
    auth();
  };
}

function auth() {
  state.step = 3;
  onboardingHeader(3, state.isLogin ? "Connectez-vous à Munu" : "Créer mon compte Munu",
    "Aucun code ne sera envoyé. Utilisez un e-mail ou numéro vous appartenant et un mot de passe pour retrouver votre compte sur un autre appareil. Le contact ne sera pas vérifié.", `
    <form class="auth-form" id="auth-form" novalidate>
      <div class="auth-grid">
        <button type="button" class="auth-option ${state.auth === "Téléphone" ? "selected" : ""}" data-auth="Téléphone">
          <span class="auth-icon">☎</span><div><strong>Téléphone</strong><span>Numéro et mot de passe</span></div>
        </button>
        <button type="button" class="auth-option ${state.auth === "Email" ? "selected" : ""}" data-auth="Email">
          <span class="auth-icon">✉</span><div><strong>Adresse e-mail</strong><span>Adresse e-mail et mot de passe</span></div>
        </button>
      </div>
      <div style="margin-top:14px" id="authField"></div>
      <p class="photo-error" id="auth-error" role="alert">${escapeHTML(state.authError)}</p>
      <div class="bottom-action"><button class="primary-btn" id="submit-auth" type="submit">${state.isLogin ? "Se connecter" : "Créer mon compte"}</button></div>
    </form>
  `);
  function updateAuthField() {
    const field = document.querySelector("#authField");
    const isPhone = state.auth === "Téléphone";
    field.innerHTML = `
      <div class="field">
        <label for="contact">${isPhone ? "Numéro de téléphone" : "Adresse e-mail"}</label>
        <input id="contact" name="contact" type="${isPhone ? "tel" : "email"}"
          autocomplete="${isPhone ? "tel" : "email"}"
          placeholder="${isPhone ? "+242 06 123 45 67" : "vous@example.com"}" required>
      </div>
      <div class="field" style="margin-top:12px">
        <label for="password">${state.isLogin ? "Mot de passe" : "Créer un mot de passe"}</label>
        <input id="password" name="password" type="password"
          autocomplete="${state.isLogin ? "current-password" : "new-password"}"
          placeholder="${state.isLogin ? "" : "Au moins 8 caractères"}"
          ${state.isLogin ? "" : 'minlength="8"'} required>
      </div>
      ${state.isLogin ? "" : `
        <div class="field" style="margin-top:12px">
          <label for="confirm-password">Confirmez le mot de passe</label>
          <input id="confirm-password" name="confirm-password" type="password"
            autocomplete="new-password" minlength="8" required>
        </div>`}`;
    translateDom(field);
  }
  updateAuthField();
  document.querySelectorAll(".auth-option").forEach(btn => btn.onclick = () => {
    document.querySelectorAll(".auth-option").forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
    state.auth = btn.dataset.auth;
    state.authError = "";
    document.querySelector("#auth-error").textContent = "";
    updateAuthField();
  });
  document.querySelector("#auth-form").onsubmit = event => {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    submitAuthentication();
  };
}

async function submitAuthentication() {
  const errorElement = document.querySelector("#auth-error");
  const button = document.querySelector("#submit-auth");
  if (!supabaseClient) {
    errorElement.textContent = "Le client Supabase n’a pas pu être chargé. Vérifiez votre connexion Internet puis rechargez l’application.";
    return;
  }
  const contact = document.querySelector("#contact").value.trim();
  const password = document.querySelector("#password").value;
  const isPhone = state.auth === "Téléphone";
  const contactKey = isPhone ? "phone" : "email";
  const isLogin = state.isLogin;
  if (!contact) {
    errorElement.textContent = translateText(`Entrez ${isPhone ? "votre numéro" : "votre adresse e-mail"}.`);
    return;
  }
  if (!isLogin && password.length < 8) {
    errorElement.textContent = translateText("Le mot de passe doit contenir au moins 8 caractères.");
    return;
  }
  if (!isLogin && password !== document.querySelector("#confirm-password").value) {
    errorElement.textContent = translateText("Les mots de passe ne correspondent pas.");
    return;
  }
  if (isPhone) state.phone = contact; else state.email = contact;
  button.disabled = true;
  button.textContent = translateText(isLogin ? "Connexion en cours..." : "Création du compte...");
  errorElement.textContent = "";
  try {
    if (isLogin) {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        [contactKey]: contact,
        password
      });
      if (error) throw error;
      if (!data.session || !data.user) throw new Error("Aucune session de connexion n’a été créée.");
      state.user = data.user;
      await loadProfileFromSupabase();
    } else {
      const { data, error } = await supabaseClient.auth.signUp({
        [contactKey]: contact,
        password,
        options: {
          data: {
            display_name: state.profileName,
            gender: state.gender,
            birth_date: state.birth,
            visibility: state.visibility === "Moins de 18 ans" ? "under_18" : "everyone",
            interests: state.interests
          }
        }
      });
      if (error) throw error;
      if (!data.session || !data.user) {
        throw new Error(translateText(isPhone
          ? "Désactivez « Confirm phone » dans Authentication > Providers pour créer un compte sans SMS de confirmation."
          : "Désactivez « Confirm email » dans Authentication > Providers pour créer un compte sans e-mail de confirmation."));
      }
      state.user = data.user;
      const { data: existingProfile, error: lookupError } = await supabaseClient
        .from("profiles")
        .select("id")
        .eq("id", state.user.id)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (existingProfile) await loadProfileFromSupabase();
    }
    state.isLogin = false;
    state.authError = "";
    if (!isLogin) {
      welcome();
      return;
    }
    dashboard();
  } catch (error) {
    state.authError = error.message || (isLogin ? "Impossible de se connecter." : "Impossible de créer le compte.");
    errorElement.textContent = state.authError;
    button.disabled = false;
    button.textContent = translateText(isLogin ? "Se connecter" : "Créer mon compte");
  }
}

function welcome() {
  state.step = 5;
  const seeds = ["Lina","Milo","Aïsha","Noah","Zoe","Kenzo"];
  shell(`
    <main class="onboarding welcome-screen">
      <header class="top-row welcome-header">
        ${brandMarkup()}
        <button class="icon-btn" id="close">×</button>
      </header>
      <div class="welcome-title">
        <h2>Bienvenue chez vous</h2>
        <p class="subtitle">Votre quartier vous attend.</p>
      </div>
      <div class="avatar-grid">${seeds.map((seed, i) => `
        <button class="avatar-option ${seed === state.profileSeed ? "selected" : ""}" data-avatar="${seed}">
          <img src="${avatar(seed, ["d7ef75","eadbca","ddd1ee","c9dceb","f4d0c5","bdd9b8"][i])}" alt="Avatar ${seed}">
        </button>`).join("")}</div>
      <div class="profile-actions">
        <button class="primary-btn" id="createAvatar">Créer un avatar</button>
        <button class="secondary-btn" id="addPhoto">Ajouter une photo de profil</button>
        <button class="text-btn" id="skip">Passer pour plus tard</button>
      </div>
    </main>
  `);
  document.querySelectorAll(".avatar-option").forEach(btn => btn.onclick = () => {
    document.querySelectorAll(".avatar-option").forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
    state.profileSeed = btn.dataset.avatar;
  });
  document.querySelector("#createAvatar").onclick = () => completeProfileSetup(false);
  document.querySelector("#skip").onclick = () => completeProfileSetup(false);
  document.querySelector("#close").onclick = () => completeProfileSetup(false);
  document.querySelector("#addPhoto").onclick = () => completeProfileSetup(true);
}

async function completeProfileSetup(openPhotoEditor) {
  try {
    await saveProfileToSupabase();
    dashboard();
    if (openPhotoEditor) openProfileEditor();
  } catch (error) {
    alert(translateText("Impossible d’enregistrer votre profil : ") + error.message);
  }
}

function getStoredVisibility() {
  if (state.profileVisibility === "friends" || state.profileVisibility === "under_18") {
    return state.profileVisibility;
  }
  return state.visibility === "Moins de 18 ans" ? "under_18" : "everyone";
}

async function getProfileStoragePath() {
  if (state.profilePhotoType !== "image") return "";
  if (!state.profileImageData) throw new Error("Choisissez une image de profil avant d’enregistrer.");
  if (!state.profileImageData.startsWith("data:")) return state.profileAvatarPath;
  const response = await fetch(state.profileImageData);
  if (!response.ok) throw new Error("Impossible de préparer cette image.");
  const image = await response.blob();
  const { data, error } = await supabaseClient.storage
    .from("munu-avatars")
    .upload(`${state.user.id}/profile`, image, { contentType: image.type, upsert: true });
  if (error) throw error;
  return data.path;
}

async function getSignedAvatarUrl(path) {
  const { data, error } = await supabaseClient.storage
    .from("munu-avatars")
    .createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

async function resolveAvatarUrl(value) {
  if (!value) return "";
  return /^https?:\/\//i.test(value) ? value : getSignedAvatarUrl(value);
}

async function saveProfileToSupabase() {
  if (!supabaseClient || !state.user) throw new Error("Vous devez être connecté à Munu.");
  const avatarPath = await getProfileStoragePath();
  const profile = {
    id: state.user.id,
    display_name: state.profileName.trim(),
    gender: state.gender,
    birth_date: state.birth,
    visibility: getStoredVisibility(),
    interests: state.interests,
    bio: state.profileBio,
    avatar_url: avatarPath || avatar(state.profileSeed, "d7ef75"),
    avatar_type: state.profilePhotoType,
    avatar_seed: state.profileSeed,
    allow_messages: state.allowMessages,
    auto_scan: state.autoScan
  };
  const { error } = await supabaseClient.from("profiles").upsert(profile, { onConflict: "id" });
  if (error) throw error;
  state.profileAvatarPath = avatarPath;
  state.profileImageData = state.profilePhotoType === "image" ? await getSignedAvatarUrl(avatarPath) : "";
  state.profileVisibility = profile.visibility;
}

async function loadProfileFromSupabase() {
  if (!supabaseClient || !state.user) throw new Error("Aucune session Munu active.");
  const { data: profile, error } = await supabaseClient
    .from("profiles")
    .select("display_name, gender, birth_date, visibility, interests, bio, avatar_url, avatar_type, avatar_seed, allow_messages, auto_scan")
    .eq("id", state.user.id)
    .single();
  if (error) throw error;
  state.profileName = profile.display_name;
  state.gender = profile.gender;
  state.birth = profile.birth_date;
  state.profileVisibility = profile.visibility;
  state.visibility = profile.visibility === "under_18" ? "Moins de 18 ans" : "Tous";
  state.interests = profile.interests || [];
  state.profileBio = profile.bio || "";
  state.profileSeed = profile.avatar_seed || "Lina";
  state.profilePhotoType = profile.avatar_type || "avatar";
  state.profileAvatarPath = profile.avatar_url || "";
  state.profileImageData = state.profilePhotoType === "image" && state.profileAvatarPath
    ? await getSignedAvatarUrl(state.profileAvatarPath)
    : "";
  state.allowMessages = profile.allow_messages;
  state.autoScan = profile.auto_scan;
  const { data: friendCount, error: countError } = await supabaseClient.rpc("get_my_friend_count");
  if (countError) throw countError;
  state.friendCount = friendCount || 0;
}

function loadSignupMetadata(user) {
  const metadata = user.user_metadata || {};
  if (!metadata.display_name || !metadata.gender || !metadata.birth_date) return false;
  state.profileName = metadata.display_name;
  state.gender = metadata.gender;
  state.birth = metadata.birth_date;
  state.visibility = metadata.visibility === "under_18" ? "Moins de 18 ans" : "Tous";
  state.profileVisibility = metadata.visibility || "everyone";
  state.interests = Array.isArray(metadata.interests) ? metadata.interests : [];
  return true;
}

function dashboard() {
  const homeAreaScanPreferenceKey = `munu-include-home-area-scan-${state.user.id}`;
  state.includeHomeAreaProfiles = localStorage.getItem(homeAreaScanPreferenceKey) === "true";
  const backgroundLocationKey = backgroundLocationPreferenceKey();
  state.backgroundLocationEnabled = Boolean(
    isNativeMunuApp && backgroundLocationKey && localStorage.getItem(backgroundLocationKey) === "true"
  );
  if (state.backgroundLocationEnabled) {
    stopNearbyWatch();
    void startBackgroundLocationTracking();
  }
  applyTheme();
  shell(`
    <main class="dashboard">
      ${dashboardHeader()}
      <section class="content" id="view"></section>
      ${bottomNav()}
    </main>
  `);
  startNotificationListener();
  startFriendPhotoFeedListener();
  void refreshMessagesUnreadBadge();
  document.querySelectorAll(".nav-item").forEach(btn => btn.onclick = () => {
    clearViewedProfile();
    state.profileReturnConversation = null;
    state.dashboardView = btn.dataset.view;
    document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    renderDashboardView();
  });
  document.querySelector("#messages").onclick = openMessages;
  document.querySelector("#header-notifications").onclick = () => {
    state.dashboardView = "notifications";
    renderDashboardView();
  };
  renderDashboardView();
}

function dashboardHeader() {
  return `<header class="dashboard-header">
    ${brandMarkup()}
    <div class="header-actions">
      <button class="icon-btn messages-icon-btn" id="messages" aria-label="Messagerie">
        ${icon("plane")}<span class="messages-unread-badge" id="messages-unread-badge" hidden></span>
      </button>
      <button class="icon-btn notification-dot" id="header-notifications" aria-label="Notifications">${icon("bell")}</button>
    </div>
  </header>`;
}

function bottomNav() {
  const items = [
    ["menu",icon("home"),"Menu"],["search",icon("search"),"Autour"],
    ["notifications",icon("bell"),"Notifications"],["reels",icon("reels"),"Réels"],["profile",icon("profile"),"Profil"]
  ];
  return `<nav class="bottom-nav">${items.map(([view, icon, label]) =>
    `<button class="nav-item ${state.dashboardView === view ? "active" : ""}" data-view="${view}">
      <span class="nav-icon">${icon}</span><span>${label}</span>
    </button>`).join("")}</nav>`;
}

function renderDashboardView() {
  if (state.newsRefreshTimer) {
    clearTimeout(state.newsRefreshTimer);
    state.newsRefreshTimer = null;
  }
  if (state.dashboardView !== "menu") {
    state.newsFeedRequestId += 1;
    state.friendPhotoFeedRequestId += 1;
    if (state.newsFeedObserver) {
      state.newsFeedObserver.disconnect();
      state.newsFeedObserver = null;
    }
  }
  const view = document.querySelector("#view");
  if (state.dashboardView === "menu") {
    view.innerHTML = menuView();
    view.querySelector("#youtube-search-form").onsubmit = event => {
      event.preventDefault();
      searchYouTubeVideos(view);
    };
    loadNewsFeed(view);
  }
  if (state.dashboardView === "search") {
    if (state.viewedProfile) {
      view.innerHTML = friendProfileView(state.viewedProfile);
      bindFriendProfileActions(view, state.viewedProfile);
      loadFriendProfile(view, state.viewedProfile);
    } else {
      view.innerHTML = searchView();
      document.querySelector("#scan-nearby").onclick = scanNearby;
      const includeHomeAreas = view.querySelector("#include-home-area-profiles");
      if (includeHomeAreas) {
        includeHomeAreas.onchange = () => {
          state.includeHomeAreaProfiles = includeHomeAreas.checked;
          const preferenceKey = `munu-include-home-area-scan-${state.user.id}`;
          localStorage.setItem(preferenceKey, String(state.includeHomeAreaProfiles));
          if (state.location) scanNearby();
        };
      }
      view.querySelectorAll(".near-profile-open").forEach(button => {
        button.onclick = () => {
          const person = state.nearbyProfiles.find(profile => profile.id === button.dataset.profileUserId);
          if (person) openFriendProfile(person);
        };
      });
      view.querySelectorAll(".friend-action").forEach(button => {
        button.onclick = () => button.dataset.action === "accept"
          ? respondToFriendRequest(button.dataset.friendshipId, true)
          : sendFriendRequest(button.dataset.userId);
      });
    }
  }
  if (state.dashboardView === "friends") {
    view.innerHTML = friendsListView();
    view.querySelector("#friends-back").onclick = () => {
      state.dashboardView = "profile";
      renderDashboardView();
    };
    loadFriendsList(view);
  }
  if (state.dashboardView === "notifications") {
    view.innerHTML = notificationsView();
    bindNotificationActions(view);
    loadNotificationHistory(view);
  }
  if (state.dashboardView === "reels") {
    view.innerHTML = reelsView();
    bindReelComposer(view);
    loadReels(view);
  }
  if (state.dashboardView === "profile") {
    view.innerHTML = profileView();
    bindProfileActions(view);
    loadProfilePosts(view);
    loadProfileReels(view);
  }
  document.querySelectorAll(".nav-item").forEach(button => {
    const activeView = state.dashboardView === "friends" ? "profile" : state.dashboardView;
    button.classList.toggle("active", button.dataset.view === activeView);
  });
  translateDom(view);
}

function menuView() {
  return `<form class="youtube-search-form" id="youtube-search-form">
      <input type="search" name="query" maxlength="120" placeholder="Rechercher sur YouTube" aria-label="Rechercher sur YouTube" required>
      <button class="youtube-search-submit" type="submit" aria-label="Lancer la recherche">${icon("search", 18)}</button>
    </form>
    <section class="youtube-search-results" id="youtube-search-results" aria-live="polite" hidden></section>
    <div class="view-title"><h2>Actualités</h2></div>
    <p class="news-intro">Les rubriques choisies dans votre profil sont actualisées automatiquement. Les articles expirent après 24 heures.</p>
    <div class="news-feed" id="news-feed" aria-live="polite">
      <div class="news-friend-posts" id="news-friend-posts"></div>
      <div class="news-topics" id="news-topics"></div>
      <div class="news-feed-pagination">
        <p class="news-feed-status scan-empty-copy" id="news-feed-status" role="status">Chargement des actualités...</p>
        <div class="news-feed-sentinel" id="news-feed-sentinel" aria-hidden="true"></div>
        <button class="small-btn" id="news-feed-load-more" type="button" hidden>Charger la suite</button>
      </div>
    </div>`;
}

function renderFriendPhotoPost(post) {
  const postId = escapeHTML(post.id);
  const authorName = post.display_name || translateText("Membre");
  const avatarMarkup = post.avatarUrl
    ? `<img src="${escapeHTML(post.avatarUrl)}" alt="">`
    : `<span>${escapeHTML(authorName.slice(0, 1).toUpperCase())}</span>`;
  const createdAt = Date.parse(post.created_at);
  const publishedDate = Number.isFinite(createdAt)
    ? new Date(createdAt).toLocaleString(state.language === "en" ? "en-US" : "fr-FR", {
      dateStyle: "medium",
      timeStyle: "short"
    })
    : "";
  const likeCount = Number(post.like_count) || 0;
  const commentCount = Number(post.comment_count) || 0;
  const liked = Boolean(post.liked_by_me);
  return `<article class="news-post friend-photo-post" data-photo-post-id="${postId}">
    <header class="news-post-header">
      <span class="news-post-avatar" aria-hidden="true">${avatarMarkup}</span>
      <div class="news-post-author">
        <strong>${escapeHTML(authorName)}</strong>
        ${publishedDate ? `<span>${escapeHTML(publishedDate)}</span>` : ""}
      </div>
    </header>
    <img class="friend-photo-image" src="${escapeHTML(post.imageUrl)}" alt="${escapeHTML(post.caption || "Photo publiée par un ami")}" loading="lazy" decoding="async">
    ${post.caption ? `<p class="friend-photo-caption">${escapeHTML(post.caption)}</p>` : ""}
    <div class="news-post-content">
      <div class="news-post-actions">
        <button class="news-like-btn friend-photo-like-btn ${liked ? "is-liked" : ""}" type="button"
          data-post-id="${postId}" data-count="${likeCount}" data-liked="${liked}"
          aria-pressed="${liked}" aria-label="${liked ? "Retirer le j’aime" : "J’aime"}">
          <span class="news-heart" aria-hidden="true">♥</span><span class="news-like-count">${likeCount}</span>
          <span class="news-like-label">${liked ? "Retirer le j’aime" : "J’aime"}</span>
        </button>
        <button class="news-comments-toggle friend-photo-comments-toggle" type="button" data-post-id="${postId}"
          data-count="${commentCount}" aria-expanded="false">
          <span aria-hidden="true">◯</span><span class="news-comment-count">${commentCount}</span>
          <span>Commenter</span>
        </button>
      </div>
      <p class="news-post-status" role="status"></p>
      <section class="news-comments friend-photo-comments" hidden></section>
    </div>
  </article>`;
}

function bindFriendPhotoPostActions(feed) {
  feed.querySelectorAll(".friend-photo-like-btn").forEach(button => {
    button.onclick = () => toggleFriendPhotoLike(button);
  });
  feed.querySelectorAll(".friend-photo-comments-toggle").forEach(button => {
    button.onclick = () => toggleFriendPhotoComments(button);
  });
}

async function fetchFriendPhotoPage(offset, pageSize) {
  if (!supabaseClient || !state.user) throw new Error("Vous devez être connecté à Munu.");
  const { data: friends, error: friendsError } = await supabaseClient.rpc("list_my_friends");
  if (friendsError) throw friendsError;
  if (!Array.isArray(friends)) throw new Error("Le service des amis a renvoyé une réponse invalide.");

  const friendById = new Map(friends.map(friend => [String(friend.user_id).toLowerCase(), friend]));
  const friendIds = [...friendById.keys()];
  if (!friendIds.length) return { posts: [], hasMore: false };

  const { data: posts, error: postsError } = await supabaseClient
    .from("photo_posts")
    .select("id, user_id, image_path, caption, created_at")
    .in("user_id", friendIds)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + pageSize);
  if (postsError) throw postsError;

  const rows = posts || [];
  const hasMore = rows.length > pageSize;
  const pagePosts = rows.slice(0, pageSize);
  if (!pagePosts.length) return { posts: [], hasMore: false };

  const { data: interactions, error: interactionsError } = await supabaseClient.rpc("get_photo_post_interactions", {
    p_post_ids: pagePosts.map(post => post.id)
  });
  if (interactionsError) throw interactionsError;
  const interactionsById = new Map((interactions || []).map(item => [item.post_id, item]));
  const friendPosts = await Promise.all(pagePosts.map(async post => {
    const { data: signedImage, error: imageError } = await supabaseClient.storage
      .from("munu-photo-posts")
      .createSignedUrl(post.image_path, 3600);
    if (imageError) throw imageError;
    const friend = friendById.get(String(post.user_id).toLowerCase());
    const displayName = friend && friend.display_name ? friend.display_name : translateText("Membre");
    return {
      ...post,
      imageUrl: signedImage.signedUrl,
      display_name: displayName,
      avatarUrl: friend ? await resolveAvatarUrl(friend.avatar_url) || avatar(displayName) : avatar(displayName),
      ...interactionsById.get(post.id)
    };
  }));
  return { posts: friendPosts, hasMore };
}

async function refreshFriendPhotoPosts(view) {
  const feed = view.querySelector("#news-friend-posts");
  if (!feed) return;
  const requestId = ++state.friendPhotoFeedRequestId;
  try {
    const page = await fetchFriendPhotoPage(0, FRIEND_PHOTO_PAGE_SIZE);
    if (requestId !== state.friendPhotoFeedRequestId || !feed.isConnected) return;
    feed.innerHTML = page.posts.map(renderFriendPhotoPost).join("");
    feed.dataset.offset = String(page.posts.length);
    feed.dataset.hasMore = String(page.hasMore);
    bindFriendPhotoPostActions(feed);
    translateDom(feed);
  } catch (error) {
    if (requestId === state.friendPhotoFeedRequestId && feed.isConnected) {
      feed.innerHTML = renderNewsFeedError(translateText("Impossible de charger les photos de vos amis : ") + error.message);
      scheduleNewsConflictDismissal(feed);
    }
  }
}

async function toggleFriendPhotoLike(button) {
  const postId = button.dataset.postId;
  const post = button.closest(".friend-photo-post");
  const status = post.querySelector(".news-post-status");
  const wasLiked = button.dataset.liked === "true";
  button.disabled = true;
  status.textContent = "";
  try {
    const query = supabaseClient.from("photo_post_likes");
    const result = wasLiked
      ? await query.delete().eq("post_id", postId).eq("user_id", state.user.id)
      : await query.insert({ post_id: postId, user_id: state.user.id });
    if (result.error) throw result.error;
    const liked = !wasLiked;
    const count = Math.max(0, Number(button.dataset.count) + (liked ? 1 : -1));
    button.dataset.liked = String(liked);
    button.dataset.count = String(count);
    button.setAttribute("aria-pressed", String(liked));
    button.setAttribute("aria-label", translateText(liked ? "Retirer le j’aime" : "J’aime"));
    button.classList.toggle("is-liked", liked);
    button.querySelector(".news-like-count").textContent = String(count);
    button.querySelector(".news-like-label").textContent = translateText(liked ? "Retirer le j’aime" : "J’aime");
  } catch (error) {
    setNewsFeedStatus(status, translateText("Impossible de modifier le j’aime sur cette photo : ") + error.message);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function toggleFriendPhotoComments(button) {
  const panel = button.closest(".friend-photo-post").querySelector(".friend-photo-comments");
  const isOpen = !panel.hidden;
  panel.hidden = isOpen;
  button.setAttribute("aria-expanded", String(!isOpen));
  if (!isOpen && panel.dataset.loaded !== "true") {
    await loadFriendPhotoComments(button.dataset.postId, panel);
  }
}

async function loadFriendPhotoComments(postId, panel) {
  panel.dataset.loaded = "false";
  panel.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement des commentaires..."))}</p>`;
  try {
    const { data, error } = await supabaseClient.rpc("list_photo_post_comments", { p_post_id: postId });
    if (error) throw error;
    const comments = await Promise.all((data || []).map(async comment => ({
      ...comment,
      avatarUrl: await resolveAvatarUrl(comment.avatar_url)
    })));
    if (!panel.isConnected) return;
    const commentMarkup = comments.length
      ? comments.map(comment => {
        const name = comment.display_name || translateText("Membre");
        const avatarMarkup = comment.avatarUrl
          ? `<img class="news-comment-avatar" src="${escapeHTML(comment.avatarUrl)}" alt="">`
          : `<span class="news-comment-avatar news-avatar-initial">${escapeHTML(name.slice(0, 1).toUpperCase())}</span>`;
        return `<div class="news-comment">${avatarMarkup}<p><strong>${escapeHTML(name)}</strong> ${escapeHTML(comment.body)}</p></div>`;
      }).join("")
      : `<p class="scan-empty-copy">${escapeHTML(translateText("Aucun commentaire pour le moment."))}</p>`;
    panel.innerHTML = `${commentMarkup}
      <form class="news-comment-form">
        <input maxlength="500" placeholder="Écrire un commentaire..." required>
        <button class="small-btn" type="submit">Envoyer</button>
      </form>
      <p class="news-comment-status" role="status"></p>`;
    panel.dataset.loaded = "true";
    translateDom(panel);
    panel.querySelector(".news-comment-form").onsubmit = async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const input = form.querySelector("input");
      const body = input.value.trim();
      const submit = form.querySelector("button");
      const status = panel.querySelector(".news-comment-status");
      if (!body) return;
      submit.disabled = true;
      status.textContent = "";
      try {
        const { error: insertError } = await supabaseClient.from("photo_post_comments").insert({
          post_id: postId,
          user_id: state.user.id,
          body
        });
        if (insertError) throw insertError;
        const toggle = panel.closest(".friend-photo-post").querySelector(".friend-photo-comments-toggle");
        const count = Number(toggle.dataset.count) + 1;
        toggle.dataset.count = String(count);
        toggle.querySelector(".news-comment-count").textContent = String(count);
        await loadFriendPhotoComments(postId, panel);
      } catch (error) {
        setNewsFeedStatus(status, translateText("Impossible d’ajouter le commentaire : ") + error.message);
      } finally {
        if (submit.isConnected) submit.disabled = false;
      }
    };
  } catch (error) {
    if (panel.isConnected) {
      panel.innerHTML = renderNewsFeedError(translateText("Impossible de charger les commentaires : ") + error.message);
      scheduleNewsConflictDismissal(panel);
    }
  }
}

async function loadNewsFeed(view) {
  const feed = view.querySelector("#news-feed");
  if (!feed) return;
  const friendPosts = feed.querySelector("#news-friend-posts");
  const topics = feed.querySelector("#news-topics");
  const status = feed.querySelector("#news-feed-status");
  const requestId = ++state.newsFeedRequestId;
  const friendRequestId = ++state.friendPhotoFeedRequestId;
  if (state.newsFeedObserver) {
    state.newsFeedObserver.disconnect();
    state.newsFeedObserver = null;
  }
  feed.dataset.loadingMore = "true";
  friendPosts.dataset.offset = "0";
  friendPosts.dataset.hasMore = "false";
  topics.dataset.offset = "0";
  topics.dataset.hasMore = "false";
  topics.innerHTML = "";

  if (!supabaseClient || !state.user) {
    topics.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les actualités : ") + "Vous devez être connecté à Munu.")}</p>`;
    status.textContent = "";
    feed.dataset.loadingMore = "false";
    return;
  }

  status.textContent = translateText("Chargement des actualités...");
  try {
    const friendPromise = fetchFriendPhotoPage(0, FRIEND_PHOTO_PAGE_SIZE).then(
      page => ({ page }),
      error => ({ error })
    );
    const newsPromise = supabaseClient.functions.invoke("news-feed", {
      body: { language: state.language, offset: 0, pageSize: NEWS_FEED_PAGE_SIZE, refresh: true }
    }).then(
      result => ({ result }),
      error => ({ error })
    );
    const friendResult = await friendPromise;
    if (!feed.isConnected || requestId !== state.newsFeedRequestId) return;
    if (friendRequestId === state.friendPhotoFeedRequestId) {
      if (friendResult.error) {
        friendPosts.innerHTML = renderNewsFeedError(translateText("Impossible de charger les photos de vos amis : ") + friendResult.error.message);
        scheduleNewsConflictDismissal(friendPosts);
      } else {
        friendPosts.innerHTML = friendResult.page.posts.map(renderFriendPhotoPost).join("");
        friendPosts.dataset.offset = String(friendResult.page.posts.length);
        friendPosts.dataset.hasMore = String(friendResult.page.hasMore);
        bindFriendPhotoPostActions(friendPosts);
        translateDom(friendPosts);
      }
    }

    const newsResult = await newsPromise;
    if (!feed.isConnected || requestId !== state.newsFeedRequestId) return;
    if (newsResult.error) throw newsResult.error;
    const { data, error } = newsResult.result;
    if (error) throw error;
    if (!data || !Array.isArray(data.articles)) {
      throw new Error("Le service d’actualités a renvoyé une réponse invalide.");
    }
    if (data.articles.some(article => !article.id)) {
      throw new Error("Les articles ne contiennent pas leur identifiant. Appliquez la mise à jour Supabase.");
    }

    const articlesWithInteractions = await hydrateNewsArticles(data.articles, data.youtubeStats);
    if (!feed.isConnected || requestId !== state.newsFeedRequestId) return;
    const refreshErrors = Array.isArray(data.refreshErrors) ? data.refreshErrors : [];
    const refreshPendingInterests = Array.isArray(data.refreshPendingInterests) ? data.refreshPendingInterests : [];
    const warning = renderNewsRefreshErrors(refreshErrors);
    if (warning) {
      topics.insertAdjacentHTML("afterbegin", warning);
      scheduleNewsConflictDismissal(topics);
    }

    if (!data.articles.length) {
      topics.dataset.hasMore = "false";
      if (refreshPendingInterests.length && state.newsPendingRetries < 6) {
        state.newsPendingRetries += 1;
        status.textContent = translateText("Les rubriques s’actualisent. Réessayez dans quelques secondes.");
        state.newsRefreshTimer = window.setTimeout(() => {
          state.newsRefreshTimer = null;
          if (state.dashboardView === "menu" && view.isConnected) loadNewsFeed(view);
        }, 10000);
        return;
      }
      state.newsPendingRetries = 0;
      const emptyMessage = Array.isArray(data.interests) && !data.interests.length
        ? "Aucun centre d’intérêt enregistré sur votre profil."
        : "Aucune actualité récente pour ces centres d’intérêt.";
      status.textContent = translateText(emptyMessage);
      return;
    }

    state.newsPendingRetries = 0;
    appendNewsSections(topics, articlesWithInteractions);
    topics.dataset.offset = String(data.articles.length);
    topics.dataset.hasMore = String(data.articles.length === NEWS_FEED_PAGE_SIZE);
    bindNewsArticleContent(topics);
    status.textContent = "";
    scheduleNewsRefresh(data.articles, view);
  } catch (error) {
    if (feed.isConnected && requestId === state.newsFeedRequestId) {
      const response = error && error.context;
      const message = response && response.status === 404
        ? translateText("La fonction Supabase news-feed n’est pas déployée.")
        : `${error.message || "Erreur inconnue."}${response && response.status ? ` (HTTP ${response.status})` : ""}`;
      topics.innerHTML = renderNewsFeedError(translateText("Impossible de charger les actualités : ") + message);
      scheduleNewsConflictDismissal(topics);
      topics.dataset.hasMore = "false";
      status.textContent = "";
    }
  } finally {
    if (feed.isConnected && requestId === state.newsFeedRequestId) {
      feed.dataset.loadingMore = "false";
      setupNewsFeedPagination(view, feed);
    }
  }
}

async function hydrateNewsArticles(articles, youtubeStats) {
  if (!articles.length) return [];
  const { data: interactions, error } = await supabaseClient.rpc("get_news_article_interactions", {
    p_article_ids: articles.map(article => article.id)
  });
  if (error) throw error;
  const interactionsById = new Map((interactions || []).map(item => [item.article_id, item]));
  return articles.map(article => ({
    ...article,
    like_count: Number(interactionsById.get(article.id)?.like_count || 0),
    comment_count: Number(interactionsById.get(article.id)?.comment_count || 0),
    liked_by_me: Boolean(interactionsById.get(article.id)?.liked_by_me),
    youtubeStats: youtubeStats && article.video_id ? youtubeStats[article.video_id] || null : null
  }));
}

function bindNewsArticleContent(topics) {
  bindNewsPostActions(topics);
  bindYouTubeMedia(topics);
  topics.querySelectorAll(".news-source-avatar-image").forEach(image => {
    image.onerror = () => {
      const fallbackUrl = image.dataset.fallbackSrc;
      if (fallbackUrl && !image.dataset.fallbackTried) {
        image.dataset.fallbackTried = "true";
        image.src = fallbackUrl;
      } else {
        image.hidden = true;
      }
    };
  });
  translateDom(topics);
}

function setupNewsFeedPagination(view, feed) {
  if (state.newsFeedObserver) {
    state.newsFeedObserver.disconnect();
    state.newsFeedObserver = null;
  }
  const friendPosts = feed.querySelector("#news-friend-posts");
  const topics = feed.querySelector("#news-topics");
  const status = feed.querySelector("#news-feed-status");
  const sentinel = feed.querySelector("#news-feed-sentinel");
  const button = feed.querySelector("#news-feed-load-more");
  const hasMore = friendPosts.dataset.hasMore === "true" || topics.dataset.hasMore === "true";
  const autoPaused = feed.dataset.autoPaused === "true";
  if (!hasMore) {
    button.hidden = true;
    if (topics.querySelector(".news-topic") || friendPosts.querySelector(".friend-photo-post")) {
      status.textContent = translateText("Fin du fil d’actualité.");
    }
    return;
  }

  button.onclick = () => {
    feed.dataset.autoPaused = "false";
    void loadMoreNewsFeed(view, feed);
  };
  if ("IntersectionObserver" in window && !autoPaused) {
    button.hidden = true;
    button.textContent = translateText("Charger la suite");
    state.newsFeedObserver = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void loadMoreNewsFeed(view, feed);
    }, { rootMargin: "600px 0px" });
    state.newsFeedObserver.observe(sentinel);
    return;
  }

  button.hidden = false;
  button.disabled = false;
  button.textContent = translateText(autoPaused ? "Réessayer" : "Charger la suite");
}

async function loadMoreNewsFeed(view, feed) {
  if (!feed.isConnected || feed.dataset.loadingMore === "true") return;
  const friendPosts = feed.querySelector("#news-friend-posts");
  const topics = feed.querySelector("#news-topics");
  const status = feed.querySelector("#news-feed-status");
  const button = feed.querySelector("#news-feed-load-more");
  const loadFriends = friendPosts.dataset.hasMore === "true";
  const loadArticles = topics.dataset.hasMore === "true";
  if (!loadFriends && !loadArticles) {
    setupNewsFeedPagination(view, feed);
    return;
  }

  feed.dataset.loadingMore = "true";
  if (button) button.disabled = true;
  status.textContent = translateText("Chargement de la suite...");
  const friendOffset = Number(friendPosts.dataset.offset) || 0;
  const articleOffset = Number(topics.dataset.offset) || 0;
  const friendRequestId = loadFriends
    ? ++state.friendPhotoFeedRequestId
    : state.friendPhotoFeedRequestId;
  const errors = [];
  try {
    const [friendResult, newsResult] = await Promise.all([
      loadFriends
        ? fetchFriendPhotoPage(friendOffset, FRIEND_PHOTO_PAGE_SIZE).then(
          page => ({ page }),
          error => ({ error })
        )
        : Promise.resolve(null),
      loadArticles
        ? supabaseClient.functions.invoke("news-feed", {
          body: {
            language: state.language,
            offset: articleOffset,
            pageSize: NEWS_FEED_PAGE_SIZE,
            refresh: false
          }
        }).then(
          result => ({ result }),
          error => ({ error })
        )
        : Promise.resolve(null)
    ]);
    if (!feed.isConnected) return;
    if (friendResult) {
      if (friendResult.error) {
        errors.push(translateText("Impossible de charger les photos de vos amis : ") + friendResult.error.message);
      } else if (friendRequestId === state.friendPhotoFeedRequestId) {
        friendPosts.insertAdjacentHTML("beforeend", friendResult.page.posts.map(renderFriendPhotoPost).join(""));
        friendPosts.dataset.offset = String(friendOffset + friendResult.page.posts.length);
        friendPosts.dataset.hasMore = String(friendResult.page.hasMore);
        bindFriendPhotoPostActions(friendPosts);
        translateDom(friendPosts);
      }
    }

    if (newsResult) {
      if (newsResult.error) {
        errors.push(translateText("Impossible de charger la suite : ") + newsResult.error.message);
      } else {
        const { data, error } = newsResult.result;
        if (error) throw error;
        if (!data || !Array.isArray(data.articles)) {
          throw new Error("Le service d’actualités a renvoyé une réponse invalide.");
        }
        if (data.articles.some(article => !article.id)) {
          throw new Error("Les articles ne contiennent pas leur identifiant. Appliquez la mise à jour Supabase.");
        }
        const articlesWithInteractions = await hydrateNewsArticles(data.articles, data.youtubeStats);
        if (!feed.isConnected) return;
        if (data.refreshErrors && data.refreshErrors.length) {
          const warning = renderNewsRefreshErrors(data.refreshErrors);
          if (warning) {
            topics.insertAdjacentHTML("afterbegin", warning);
            scheduleNewsConflictDismissal(topics);
          }
        }
        appendNewsSections(topics, articlesWithInteractions);
        topics.dataset.offset = String(articleOffset + data.articles.length);
        topics.dataset.hasMore = String(data.articles.length === NEWS_FEED_PAGE_SIZE);
        bindNewsArticleContent(topics);
      }
    }
  } catch (error) {
    errors.push(translateText("Impossible de charger la suite : ") + error.message);
  } finally {
    if (feed.isConnected) {
      feed.dataset.loadingMore = "false";
      feed.dataset.autoPaused = String(errors.length > 0);
      if (button) button.disabled = false;
      const statusMessage = errors.length ? errors.join(" ") : translateText("Fin du fil d’actualité.");
      setNewsFeedStatus(status, statusMessage);
      setupNewsFeedPagination(view, feed);
      if (!errors.length && (friendPosts.dataset.hasMore === "true" || topics.dataset.hasMore === "true")) {
        status.textContent = "";
      }
    }
  }
}

function scheduleNewsRefresh(articles, view) {
  const expiries = articles
    .map(article => Date.parse(article.expires_at))
    .filter(expiry => Number.isFinite(expiry) && expiry > Date.now());
  if (!expiries.length) return;
  const delay = Math.max(5000, Math.min(...expiries) - Date.now() + 5000);
  state.newsRefreshTimer = window.setTimeout(() => {
    state.newsRefreshTimer = null;
    if (state.dashboardView === "menu" && view.isConnected) loadNewsFeed(view);
  }, delay);
}

function renderNewsRefreshErrors(errors) {
  if (!errors.length) return "";
  const details = errors.map(item => {
    const interest = translateText(String(item.interest || "Actualités"));
    const message = String(item.message || "Erreur d’actualisation.");
    const isConflict = /\bconflict\b|\b409\b|duplicate key/i.test(message);
    return `<li${isConflict ? ' data-news-conflict="true"' : ""}><strong>${escapeHTML(interest)} :</strong> ${escapeHTML(message)}</li>`;
  }).join("");
  return `<aside class="news-warning" role="status">
    <strong>${escapeHTML(translateText("Certaines rubriques n’ont pas pu être actualisées : "))}</strong>
    <ul>${details}</ul>
  </aside>`;
}

function renderNewsFeedError(message) {
  const isConflict = /\bconflict\b|\b409\b|duplicate key/i.test(message);
  return `<p class="scan-error"${isConflict ? ' data-news-conflict="true"' : ""}>${escapeHTML(message)}</p>`;
}

function setNewsFeedStatus(status, message) {
  status.textContent = message;
  if (/\bconflict\b|\b409\b|duplicate key/i.test(message)) {
    window.setTimeout(() => {
      if (status.isConnected && status.textContent === message) status.textContent = "";
    }, NEWS_CONFLICT_AUTO_DISMISS_MS);
  }
}

function scheduleNewsConflictDismissal(root) {
  root.querySelectorAll("[data-news-conflict='true']").forEach(item => {
    window.setTimeout(() => {
      if (!item.isConnected) return;
      const list = item.closest("ul");
      const warning = item.closest(".news-warning");
      item.remove();
      if (list && !list.querySelector("li") && warning) warning.remove();
    }, NEWS_CONFLICT_AUTO_DISMISS_MS);
  });
}

function appendNewsSections(target, articles) {
  const sections = new Map(
    [...target.querySelectorAll(".news-topic")].map(section => [section.dataset.interest, section])
  );
  articles.forEach(article => {
    const interest = String(article.interest || "Actualités");
    let section = sections.get(interest);
    if (!section) {
      section = document.createElement("section");
      section.className = "news-topic";
      section.dataset.interest = interest;
      section.innerHTML = `<h3>${escapeHTML(translateText(interest))}</h3><div class="news-cards"></div>`;
      target.append(section);
      sections.set(interest, section);
    }
    section.querySelector(".news-cards").insertAdjacentHTML("beforeend", renderNewsArticle(article));
  });
}

function renderNewsArticle(article) {
  const isVideo = article.media_type === "video" && article.video_id;
  const isYouTube = isVideo && (
    article.video_provider === "youtube" ||
    /(?:youtube\.com|youtu\.be)/i.test(String(article.article_url || "")) ||
    String(article.source_name || "").toLowerCase().includes("youtube")
  );
  const mediaMarkup = isVideo
    ? (isYouTube
        ? youtubeVideoPosterMarkup(
          article.video_id,
          article.image_url || `https://i.ytimg.com/vi/${article.video_id}/hqdefault.jpg`,
          article.title || "Vidéo",
          article.image_fallback || ""
        )
        : `<iframe class="news-iframe" src="${escapeHTML(article.embed_url || article.article_url)}" title="${escapeHTML(article.title || "Vidéo")}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`)
    : article.image_url
      ? `<img class="news-image" src="${escapeHTML(article.image_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
         <div class="news-image-placeholder" hidden>${escapeHTML(translateText("Image indisponible"))}</div>`
      : `<div class="news-image-placeholder">${escapeHTML(translateText("Image indisponible"))}</div>`;
  const publishedAt = Date.parse(article.published_at);
  const publishedDate = Number.isFinite(publishedAt)
    ? new Date(publishedAt).toLocaleString(state.language === "en" ? "en-US" : "fr-FR", { dateStyle: "short", timeStyle: "short" })
    : "";
  const articleId = escapeHTML(article.id);
  const sourceUrl = article.source_url || article.article_url;
  const sourceOrigin = new URL(sourceUrl).origin;
  const sourceIconUrl = article.source_avatar_url || `${sourceOrigin}/favicon.ico`;
  const sourceIconFallbackUrl = `https://www.google.com/s2/favicons?domain_url=${encodeURIComponent(sourceUrl)}&sz=128`;
  const sourceInitial = escapeHTML((article.source_name || "GNews").slice(0, 1).toUpperCase());
  const youtubeStats = isYouTube ? renderYouTubePublicStats(article.video_id, article.youtubeStats) : "";
  return `<article class="news-post">
    <header class="news-post-header">
      <span class="news-post-avatar" aria-hidden="true">
        <span>${sourceInitial}</span>
        <img class="news-source-avatar-image" src="${escapeHTML(sourceIconUrl)}" data-fallback-src="${escapeHTML(sourceIconFallbackUrl)}" alt="" loading="lazy" decoding="async">
      </span>
      <div class="news-post-author">
        <strong>${escapeHTML(article.source_name || "Source")}</strong>
        <span>${escapeHTML(translateText(article.interest))}</span>
      </div>
    </header>
    <div class="news-card">
      <div class="${isVideo ? "news-video-wrap" : "news-image-wrap"}">${mediaMarkup}</div>
      <div class="news-copy">
        <h4>${escapeHTML(article.title)}</h4>
        ${article.description ? `<p>${escapeHTML(article.description)}</p>` : ""}
        <a class="news-read-link" href="${escapeHTML(article.article_url)}" target="_blank" rel="noopener noreferrer">
          ${isVideo ? "Voir la vidéo" : "Lire l’article"}${publishedDate ? ` · ${escapeHTML(publishedDate)}` : ""}
        </a>
      </div>
    </div>
    <div class="news-post-content">
      ${youtubeStats}
      <div class="news-post-actions">
        <button class="news-like-btn ${article.liked_by_me ? "is-liked" : ""}" type="button"
          data-article-id="${articleId}" data-count="${article.like_count}" data-liked="${article.liked_by_me}"
          aria-pressed="${article.liked_by_me}" aria-label="${article.liked_by_me ? "Retirer le j’aime" : "J’aime"}">
          <span class="news-heart" aria-hidden="true">♥</span><span class="news-like-count">${article.like_count}</span>
          <span class="news-like-label">${article.liked_by_me ? "Retirer le j’aime" : "J’aime"}</span>
        </button>
        <button class="news-comments-toggle" type="button" data-article-id="${articleId}"
          data-count="${article.comment_count}" aria-expanded="false">
          <span aria-hidden="true">◯</span><span class="news-comment-count">${article.comment_count}</span>
          <span>Commenter</span>
        </button>
      </div>
      <p class="news-post-status" role="status"></p>
      <section class="news-comments" hidden></section>
    </div>
  </article>`;
}

function youtubeVideoPosterMarkup(videoId, thumbnailUrl, title, fallbackThumbnailUrl = "") {
  const safeTitle = escapeHTML(title);
  return `<button class="news-video-poster" type="button" data-youtube-id="${escapeHTML(videoId)}"
      data-video-title="${safeTitle}" aria-label="${escapeHTML(translateText("Lire la vidéo de"))} ${safeTitle}">
    <img class="news-image" src="${escapeHTML(thumbnailUrl)}" data-fallback-src="${escapeHTML(fallbackThumbnailUrl)}" alt="${safeTitle}" loading="lazy" decoding="async" referrerpolicy="no-referrer">
    <span class="news-video-play" aria-hidden="true">▶</span>
  </button>
  <div class="news-image-placeholder" hidden>${escapeHTML(translateText("Image indisponible"))}</div>`;
}

function formatYouTubeCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? new Intl.NumberFormat(state.language === "en" ? "en-US" : "fr-FR").format(value)
    : "—";
}

function renderYouTubePublicStats(videoId, stats) {
  const likes = stats
    ? stats.likeCount === null ? translateText("Masqués") : formatYouTubeCount(stats.likeCount)
    : "—";
  const comments = stats
    ? stats.commentCount === null ? translateText("Désactivés") : formatYouTubeCount(stats.commentCount)
    : "—";
  return `<div class="youtube-public-stats">
      <span><span class="youtube-public-like" aria-hidden="true">♥</span> ${escapeHTML(likes)} ${escapeHTML(translateText("J’aime sur YouTube"))}</span>
      <button class="youtube-comments-toggle" type="button" data-video-id="${escapeHTML(videoId)}" aria-expanded="false">
        ◯ ${escapeHTML(comments)} ${escapeHTML(translateText("Commentaires YouTube"))}
      </button>
    </div>
    <section class="youtube-comments" hidden></section>`;
}

function renderYouTubeSearchResult(video) {
  const publishedAt = Date.parse(video.publishedAt);
  const publishedDate = Number.isFinite(publishedAt)
    ? new Date(publishedAt).toLocaleDateString(state.language === "en" ? "en-US" : "fr-FR")
    : "";
  const stats = renderYouTubePublicStats(video.id, video);
  return `<article class="youtube-result">
      <div class="news-video-wrap">${youtubeVideoPosterMarkup(video.id, video.thumbnailUrl, video.title, video.thumbnailFallbackUrl)}</div>
      <div class="youtube-result-copy">
        <h3>${escapeHTML(video.title)}</h3>
        <p class="youtube-result-channel">${escapeHTML(video.channelTitle)}${publishedDate ? ` · ${escapeHTML(publishedDate)}` : ""}</p>
        ${video.description ? `<p class="youtube-result-description">${escapeHTML(video.description)}</p>` : ""}
        ${stats}
      </div>
    </article>`;
}

async function edgeFunctionErrorMessage(error) {
  const response = error && error.context;
  if (response && typeof response.clone === "function") {
    const bodyText = await response.clone().text();
    if (bodyText) {
      try {
        const body = JSON.parse(bodyText);
        if (body && typeof body.error === "string") return body.error;
      } catch (parseError) {
        if (!(parseError instanceof SyntaxError)) throw parseError;
      }
    }
    if (response.status) return `${error.message || "Erreur inconnue"} (HTTP ${response.status})`;
  }
  return error && typeof error.message === "string" ? error.message : String(error);
}

async function searchYouTubeVideos(view) {
  const form = view.querySelector("#youtube-search-form");
  const input = form.querySelector('input[name="query"]');
  const results = view.querySelector("#youtube-search-results");
  const submit = form.querySelector('button[type="submit"]');
  const query = input.value.trim();
  if (!query) return;

  const requestId = ++state.youtubeSearchRequestId;
  results.hidden = false;
  results.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Recherche YouTube en cours..."))}</p>`;
  submit.disabled = true;
  try {
    if (!supabaseClient || !state.user) throw new Error("Vous devez être connecté à Munu.");
    const { data, error } = await supabaseClient.functions.invoke("news-feed", {
      body: { language: state.language, query }
    });
    if (error) throw error;
    if (!data || !Array.isArray(data.videos)) {
      throw new Error("Le service YouTube a renvoyé une réponse invalide.");
    }
    if (requestId !== state.youtubeSearchRequestId || !results.isConnected) return;
    results.innerHTML = data.videos.length
      ? data.videos.map(renderYouTubeSearchResult).join("")
      : `<p class="scan-empty-copy">${escapeHTML(translateText("Aucun résultat trouvé."))}</p>`;
    bindYouTubeMedia(results);
    bindYouTubeComments(results);
    translateDom(results);
  } catch (error) {
    if (requestId === state.youtubeSearchRequestId && results.isConnected) {
      const message = await edgeFunctionErrorMessage(error);
      results.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de rechercher sur YouTube : ") + message)}</p>`;
    }
  } finally {
    if (requestId === state.youtubeSearchRequestId && submit.isConnected) submit.disabled = false;
  }
}

function bindNewsPostActions(feed) {
  feed.querySelectorAll(".news-like-btn").forEach(button => {
    button.onclick = () => toggleNewsLike(button);
  });
  feed.querySelectorAll(".news-comments-toggle").forEach(button => {
    button.onclick = () => toggleNewsComments(button);
  });
  bindYouTubeComments(feed);
}

function bindYouTubeMedia(root) {
  root.querySelectorAll(".news-image").forEach(image => {
    image.onerror = () => {
      const fallbackUrl = image.dataset.fallbackSrc;
      if (fallbackUrl && !image.dataset.fallbackTried && fallbackUrl !== image.src) {
        image.dataset.fallbackTried = "true";
        image.src = fallbackUrl;
        return;
      }
      const poster = image.closest(".news-video-poster");
      const fallback = poster ? poster.nextElementSibling : image.nextElementSibling;
      if (poster) poster.hidden = true;
      else image.hidden = true;
      if (fallback) fallback.hidden = false;
    };
  });
  root.querySelectorAll(".news-video-poster").forEach(button => {
    button.onclick = () => {
      const videoId = button.dataset.youtubeId;
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId || "")) return;
      const player = document.createElement("iframe");
      player.className = "news-iframe";
      player.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&controls=1&rel=0`;
      player.title = button.dataset.videoTitle || "Vidéo YouTube";
      player.loading = "lazy";
      player.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      player.allowFullscreen = true;
      button.replaceWith(player);
    };
  });
}

function bindYouTubeComments(root) {
  root.querySelectorAll(".youtube-comments-toggle").forEach(button => {
    button.onclick = () => toggleYouTubeComments(button);
  });
}

async function toggleYouTubeComments(button) {
  const panel = button.closest("article").querySelector(".youtube-comments");
  const isOpen = !panel.hidden;
  panel.hidden = isOpen;
  button.setAttribute("aria-expanded", String(!isOpen));
  if (!isOpen && panel.dataset.loaded !== "true") {
    await loadYouTubeComments(button.dataset.videoId, panel);
  }
}

async function loadYouTubeComments(videoId, panel) {
  panel.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement des commentaires YouTube..."))}</p>`;
  try {
    const cacheKey = `${state.language}:${videoId}`;
    let data = state.youtubeCommentsCache[cacheKey];
    if (!data) {
      const { data: response, error } = await supabaseClient.functions.invoke("news-feed", {
        body: { language: state.language, commentVideoId: videoId }
      });
      if (error) throw error;
      if (!response || !Array.isArray(response.comments)) {
        throw new Error("Le service YouTube a renvoyé une réponse invalide.");
      }
      data = response;
      state.youtubeCommentsCache[cacheKey] = data;
    }
    if (!panel.isConnected) return;
    if (data.commentsDisabled) {
      panel.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Les commentaires sont désactivés pour cette vidéo."))}</p>`;
    } else if (!data.comments.length) {
      panel.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Aucun commentaire public disponible."))}</p>`;
    } else {
      panel.innerHTML = data.comments.map(comment => `
        <div class="youtube-comment">
          <strong>${escapeHTML(comment.author)}</strong>
          <p>${escapeHTML(comment.text)}</p>
        </div>`).join("");
    }
    panel.dataset.loaded = "true";
    translateDom(panel);
  } catch (error) {
    if (!panel.isConnected) return;
    const message = await edgeFunctionErrorMessage(error);
    panel.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les commentaires YouTube : ") + message)}</p>`;
  }
}

async function toggleNewsLike(button) {
  const articleId = button.dataset.articleId;
  const post = button.closest(".news-post");
  const status = post.querySelector(".news-post-status");
  const wasLiked = button.dataset.liked === "true";
  button.disabled = true;
  status.textContent = "";
  try {
    const query = supabaseClient.from("news_likes");
    const result = wasLiked
      ? await query.delete().eq("article_id", articleId).eq("user_id", state.user.id)
      : await query.insert({ article_id: articleId, user_id: state.user.id });
    if (result.error) throw result.error;
    const liked = !wasLiked;
    const count = Math.max(0, Number(button.dataset.count) + (liked ? 1 : -1));
    button.dataset.liked = String(liked);
    button.dataset.count = String(count);
    button.setAttribute("aria-pressed", String(liked));
    button.setAttribute("aria-label", translateText(liked ? "Retirer le j’aime" : "J’aime"));
    button.classList.toggle("is-liked", liked);
    button.querySelector(".news-like-count").textContent = String(count);
    button.querySelector(".news-like-label").textContent = translateText(liked ? "Retirer le j’aime" : "J’aime");
  } catch (error) {
    setNewsFeedStatus(status, translateText("Impossible de modifier le j’aime sur cette actualité : ") + error.message);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function toggleNewsComments(button) {
  const post = button.closest(".news-post");
  const panel = post.querySelector(".news-comments");
  const isOpen = !panel.hidden;
  panel.hidden = isOpen;
  button.setAttribute("aria-expanded", String(!isOpen));
  if (!isOpen && panel.dataset.loaded !== "true") {
    await loadNewsComments(button.dataset.articleId, panel);
  }
}

async function loadNewsComments(articleId, panel) {
  panel.dataset.loaded = "false";
  panel.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement des commentaires..."))}</p>`;
  try {
    const { data, error } = await supabaseClient.rpc("list_news_article_comments", { p_article_id: articleId });
    if (error) throw error;
    const comments = await Promise.all((data || []).map(async comment => ({
      ...comment,
      avatarUrl: await resolveAvatarUrl(comment.avatar_url)
    })));
    const commentMarkup = comments.length
      ? comments.map(comment => {
        const name = comment.display_name || "Membre";
        const avatarMarkup = comment.avatarUrl
          ? `<img class="news-comment-avatar" src="${escapeHTML(comment.avatarUrl)}" alt="">`
          : `<span class="news-comment-avatar news-avatar-initial">${escapeHTML(name.slice(0, 1).toUpperCase())}</span>`;
        return `<div class="news-comment">${avatarMarkup}<p><strong>${escapeHTML(name)}</strong> ${escapeHTML(comment.body)}</p></div>`;
      }).join("")
      : `<p class="scan-empty-copy">${escapeHTML(translateText("Aucun commentaire pour le moment."))}</p>`;
    panel.innerHTML = `${commentMarkup}
      <form class="news-comment-form">
        <input maxlength="500" placeholder="Écrire un commentaire..." required>
        <button class="small-btn" type="submit">Envoyer</button>
      </form>
      <p class="news-comment-status" role="status"></p>`;
    panel.dataset.loaded = "true";
    translateDom(panel);
    panel.querySelector(".news-comment-form").onsubmit = async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const input = form.querySelector("input");
      const body = input.value.trim();
      const submit = form.querySelector("button");
      const status = panel.querySelector(".news-comment-status");
      if (!body) return;
      submit.disabled = true;
      status.textContent = "";
      try {
        const { error: insertError } = await supabaseClient.from("news_comments").insert({
          article_id: articleId,
          user_id: state.user.id,
          body
        });
        if (insertError) throw insertError;
        const toggle = panel.closest(".news-post").querySelector(".news-comments-toggle");
        const count = Number(toggle.dataset.count) + 1;
        toggle.dataset.count = String(count);
        toggle.querySelector(".news-comment-count").textContent = String(count);
        await loadNewsComments(articleId, panel);
      } catch (error) {
        setNewsFeedStatus(status, translateText("Impossible d’ajouter le commentaire : ") + error.message);
      } finally {
        if (submit.isConnected) submit.disabled = false;
      }
    };
  } catch (error) {
    panel.innerHTML = renderNewsFeedError(translateText("Impossible de charger les commentaires de cette actualité : ") + error.message);
    scheduleNewsConflictDismissal(panel);
  }
}

function searchView() {
  const isScanning = state.locationStatus === "loading";
  const buttonLabel = isScanning ? "Localisation en cours..." : state.location ? "Actualiser le scan" : "Lancer le scan";
  const countLabel = state.language === "en"
    ? `${state.nearbyProfiles.length} ${state.nearbyProfiles.length === 1 ? "member" : "members"} found within 2 km.`
    : `${state.nearbyProfiles.length} ${state.nearbyProfiles.length === 1 ? "membre trouvé" : "membres trouvés"} dans un rayon de 2 km.`;
  const markers = state.nearbyProfiles.filter(person => person.locationType !== "home_area").map(person => {
    const angle = person.bearing * Math.PI / 180;
    const offset = Math.min(person.distance / 40, 40);
    const left = Math.max(8, Math.min(92, 50 + Math.sin(angle) * offset));
    const top = Math.max(10, Math.min(90, 50 - Math.cos(angle) * offset));
    return `<img class="map-avatar" src="${escapeHTML(personAvatar(person))}" style="left:${left}%;top:${top}%" alt="${escapeHTML(person.name)}">`;
  }).join("");
  return `<div class="view-title"><h2>Autour de vous</h2><span>Rayon 2 km</span></div>
    <section class="scan-controls">
      <button class="primary-btn" id="scan-nearby" ${isScanning ? "disabled" : ""}>${buttonLabel}</button>
      <p class="scan-privacy">Les profils affichés sont de vrais membres ayant activé la découverte. Votre position exacte n’est jamais montrée.</p>
      ${getAge(state.birth) >= 18 ? `<label class="home-area-scan-option">
        <input id="include-home-area-profiles" type="checkbox" class="settings-switch" ${state.includeHomeAreaProfiles ? "checked" : ""} ${isScanning ? "disabled" : ""}>
        <span><strong>Inclure les profils proches de leur zone habituelle</strong><small>Ces profils ont choisi de partager une position approximative et peuvent être hors ligne.</small></span>
      </label>` : ""}
      ${isNativeMunuApp
        ? state.backgroundLocationEnabled ? "" : `<p class="scan-privacy">Activez la localisation en arrière-plan dans les réglages pour rester visible dans le scan lorsque l’application est en arrière-plan.</p>`
        : `<p class="scan-privacy">Sur le site, la localisation fonctionne tant que la page est ouverte. Le suivi en arrière-plan nécessite l’application mobile.</p>`}
      ${state.locationError ? `<p class="scan-error" role="status">${escapeHTML(state.locationError)}</p>` : ""}
      ${state.location ? `<p class="scan-result-count" role="status">${countLabel}</p>` : `<p class="scan-empty-copy">Activez la localisation pour rechercher des profils dans un rayon de 2 km.</p>`}
    </section>
    <div class="scan-map">
      ${state.location ? `<div class="user-map-card" role="img" aria-label="${escapeHTML(translateText("Votre position"))} : ${escapeHTML(state.profileName)}">
        <span class="user-map-card-depth" aria-hidden="true"></span>
        <div class="user-map-card-surface">
          <img src="${escapeHTML(profilePhoto())}" alt="">
          <span>${escapeHTML(state.profileName)}</span>
        </div>
      </div>` : '<div class="scan-map-prompt">Votre position apparaîtra ici après autorisation.</div>'}
      ${markers}
    </div>
    ${state.location ? `<div class="profile-strip">${state.nearbyProfiles.map(person => `
        <div class="near-profile">
          <button class="near-profile-open" type="button" data-profile-user-id="${escapeHTML(person.id)}" aria-label="${escapeHTML(translateText("Voir le profil de"))} ${escapeHTML(person.name)}">
            <img src="${escapeHTML(personAvatar(person))}" alt=""><strong>${escapeHTML(person.name)}, ${person.age}</strong><span>${nearbyProfileDistanceLabel(person)}</span>
            ${person.locationType === "home_area" ? `<small class="near-profile-origin">${translateText("Zone habituelle")} · ${translateText("Ce profil peut être hors ligne.")}</small>` : ""}
          </button>
          ${person.locationType === "home_area" && ["none", "outgoing"].includes(person.friendshipStatus)
            ? `<p class="home-area-request-note">Votre demande sera visible à sa prochaine connexion.</p>`
            : ""}
          <button class="small-btn friend-action" data-user-id="${escapeHTML(person.id)}" data-friendship-id="${escapeHTML(person.friendshipId || "")}" data-action="${person.friendshipStatus === "incoming" ? "accept" : "request"}" ${person.friendshipStatus === "friends" || person.friendshipStatus === "outgoing" ? "disabled" : ""}>
            ${friendActionLabel(person.friendshipStatus)}</button></div>`).join("") || '<p class="scan-empty-copy">Aucun profil trouvé dans ce rayon.</p>'}</div>` : ""}`;
}

function clearViewedProfile() {
  state.viewedProfile = null;
  state.viewedProfileReturnView = null;
  state.viewedProfilePosts = [];
  state.viewedProfilePostsLoading = false;
  state.viewedProfilePostsError = "";
  state.viewedProfileReels = [];
  state.viewedProfileReelsLoading = false;
  state.viewedProfileReelsError = "";
  state.viewedProfileTab = "posts";
  state.viewedProfileRequestId = null;
}

function openFriendProfile(person) {
  const returnView = state.dashboardView;
  clearViewedProfile();
  state.viewedProfileReturnView = returnView;
  state.viewedProfile = person;
  state.dashboardView = "search";
  renderDashboardView();
}

function friendProfileView(person) {
  const age = Number.isInteger(person.age)
    ? `${person.age} ${state.language === "en" ? "years old" : "ans"}`
    : "";
  const distance = Number.isFinite(person.distance)
    ? person.locationType === "home_area"
      ? `${translateText("Zone habituelle")} · ${nearbyProfileDistanceLabel(person)}`
      : `${formatDistance(person.distance)} ${state.language === "en" ? translateText("away") : "de vous"}`
    : "";
  const interests = (person.interests || []).map(interest => `<span>${escapeHTML(interest)}</span>`).join("");
  return `<div class="friend-profile">
    <div class="friend-profile-topbar">
      <button class="friend-profile-back" id="friend-profile-back" type="button" aria-label="${escapeHTML(translateText("Retour"))}">‹</button>
      <strong>${escapeHTML(person.name)}</strong>
    </div>
    <section class="instagram-profile">
      <div class="profile-summary">
        <div class="profile-avatar-wrap"><img id="friend-profile-avatar" src="${escapeHTML(personAvatar(person))}" alt="${escapeHTML(person.name)}"></div>
        <div class="profile-stat"><strong id="friend-profile-photo-count">—</strong><span>publications</span></div>
        <div class="profile-stat"><strong id="friend-profile-reel-count">—</strong><span>Réels</span></div>
      </div>
      <div class="profile-bio">
        <strong id="friend-profile-name">${escapeHTML(person.name)}</strong>
        <span class="friend-profile-age" id="friend-profile-age">${escapeHTML(age)}</span>
        <p id="friend-profile-bio">${escapeHTML(person.bio || "Chargement du profil...")}</p>
        <div class="profile-tags" id="friend-profile-interests">${interests}</div>
        <p class="profile-distance" id="friend-profile-distance" ${distance ? "" : "hidden"}>${escapeHTML(distance)}</p>
        ${person.locationType === "home_area" ? `<p class="home-area-request-note">${translateText("Ce profil peut être hors ligne.")}${["none", "outgoing"].includes(person.friendshipStatus) ? ` ${translateText("Votre demande sera visible à sa prochaine connexion.")}` : ""}</p>` : ""}
        <p class="friend-profile-info-status" id="friend-profile-info-status" role="status"></p>
      </div>
      <div class="friend-profile-actions">
        ${person.friendshipStatus === "friends"
          ? '<button class="primary-btn" id="friend-profile-message" type="button">Envoyer un message</button>'
          : `<button class="small-btn friend-profile-friend-action" type="button" data-user-id="${escapeHTML(person.id)}" data-friendship-id="${escapeHTML(person.friendshipId || "")}" data-action="${person.friendshipStatus === "incoming" ? "accept" : "request"}" ${person.friendshipStatus === "outgoing" ? "disabled" : ""}>${friendActionLabel(person.friendshipStatus)}</button>`}
      </div>
      <div class="profile-tabs" role="tablist" aria-label="Publications du profil">
        <button type="button" role="tab" data-friend-profile-tab="posts" aria-controls="friend-profile-content" aria-selected="${state.viewedProfileTab === "posts"}" class="${state.viewedProfileTab === "posts" ? "active" : ""}" aria-label="Publications">${icon("grid", 21)}</button>
        <button type="button" role="tab" data-friend-profile-tab="reels" aria-controls="friend-profile-content" aria-selected="${state.viewedProfileTab === "reels"}" class="${state.viewedProfileTab === "reels" ? "active" : ""}" aria-label="Réels">${icon("reels", 21)}</button>
      </div>
      <div class="profile-content" id="friend-profile-content" role="tabpanel" aria-live="polite"></div>
    </section>
  </div>`;
}

function bindFriendProfileActions(view, person) {
  view.querySelector("#friend-profile-back").onclick = () => {
    const returnView = state.viewedProfileReturnView || "search";
    const returnConversation = state.profileReturnConversation;
    state.profileReturnConversation = null;
    clearViewedProfile();
    state.dashboardView = returnView;
    renderDashboardView();
    if (returnConversation) openConversation(returnConversation.person, returnConversation.conversationId);
  };
  const messageButton = view.querySelector("#friend-profile-message");
  if (messageButton) {
    messageButton.onclick = () => openConversation({
      id: person.id,
      name: person.name,
      avatarUrl: person.avatarUrl,
      seed: person.name
    });
  }
  const friendAction = view.querySelector(".friend-profile-friend-action");
  if (friendAction) {
    friendAction.onclick = () => {
      if (friendAction.dataset.action === "accept") {
        clearViewedProfile();
        respondToFriendRequest(friendAction.dataset.friendshipId, true);
      } else {
        sendFriendRequest(friendAction.dataset.userId);
      }
    };
  }
  view.querySelectorAll("[data-friend-profile-tab]").forEach(button => {
    button.onclick = () => {
      state.viewedProfileTab = button.dataset.friendProfileTab;
      view.querySelectorAll("[data-friend-profile-tab]").forEach(tab => {
        const selected = tab === button;
        tab.classList.toggle("active", selected);
        tab.setAttribute("aria-selected", String(selected));
      });
      renderFriendProfileContent(view);
    };
  });
}

function loadFriendProfile(view, person) {
  if (state.viewedProfileRequestId === person.id) return;
  state.viewedProfileRequestId = person.id;
  state.viewedProfilePostsLoading = true;
  state.viewedProfileReelsLoading = true;
  renderFriendProfileContent(view);
  loadFriendProfileDetails(view, person);
  loadFriendProfilePosts(view, person);
  loadFriendProfileReels(view, person);
}

function isFriendProfileVisible(view, profileId) {
  return view.isConnected && state.viewedProfile &&
    String(state.viewedProfile.id) === String(profileId) &&
    view.querySelector("#friend-profile-content");
}

async function loadFriendProfileDetails(view, person) {
  try {
    const { data, error } = await supabaseClient.rpc("get_visible_profile", { p_user_id: person.id });
    if (error) throw error;
    const profile = Array.isArray(data) ? data[0] : null;
    if (!profile) throw new Error("Ce profil n’est pas disponible ou n’est pas accessible.");
    const avatarUrl = await resolveAvatarUrl(profile.avatar_url) || personAvatar(person);
    if (!isFriendProfileVisible(view, person.id)) return;
    state.viewedProfile = {
      ...state.viewedProfile,
      id: profile.user_id,
      name: profile.display_name,
      age: profile.age,
      bio: profile.bio,
      interests: profile.interests || [],
      avatarUrl
    };
    view.querySelector("#friend-profile-avatar").src = avatarUrl;
    view.querySelector("#friend-profile-name").textContent = profile.display_name;
    view.querySelector("#friend-profile-age").textContent = Number.isInteger(profile.age)
      ? `${profile.age} ${state.language === "en" ? "years old" : "ans"}`
      : "";
    view.querySelector("#friend-profile-bio").textContent = profile.bio || translateText("Aucune biographie renseignée.");
    view.querySelector("#friend-profile-interests").innerHTML = (profile.interests || [])
      .map(interest => `<span>${escapeHTML(interest)}</span>`).join("");
    const infoStatus = view.querySelector("#friend-profile-info-status");
    infoStatus.textContent = "";
    infoStatus.hidden = true;
  } catch (error) {
    if (!isFriendProfileVisible(view, person.id)) return;
    const infoStatus = view.querySelector("#friend-profile-info-status");
    infoStatus.className = "scan-error friend-profile-info-status";
    infoStatus.textContent = `${translateText("Impossible de charger le profil : ")}${error.message}`;
  }
}

async function loadFriendProfilePosts(view, person) {
  try {
    const { data, error } = await supabaseClient
      .from("photo_posts")
      .select("id, user_id, image_path, caption, created_at")
      .eq("user_id", person.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    const posts = await Promise.all((data || []).map(async post => {
      const { data: signedImage, error: imageError } = await supabaseClient.storage
        .from("munu-photo-posts")
        .createSignedUrl(post.image_path, 3600);
      if (imageError) throw imageError;
      return { ...post, imageUrl: signedImage.signedUrl };
    }));
    if (!isFriendProfileVisible(view, person.id)) return;
    state.viewedProfilePosts = posts;
    view.querySelector("#friend-profile-photo-count").textContent = String(posts.length);
  } catch (error) {
    if (!isFriendProfileVisible(view, person.id)) return;
    state.viewedProfilePostsError = error.message || "Erreur inconnue.";
  } finally {
    if (isFriendProfileVisible(view, person.id)) {
      state.viewedProfilePostsLoading = false;
      renderFriendProfileContent(view);
    }
  }
}

async function loadFriendProfileReels(view, person) {
  try {
    const { data, error } = await supabaseClient.rpc("list_friend_reels", {
      p_user_id: person.id,
      p_limit: 50
    });
    if (error) throw error;
    const reels = await Promise.all((data || []).map(async reel => {
      const { data: signedVideo, error: videoError } = await supabaseClient.storage
        .from("munu-reels")
        .createSignedUrl(reel.video_path, 3600);
      if (videoError) throw videoError;
      return {
        ...reel,
        videoUrl: signedVideo.signedUrl,
        avatarUrl: await resolveAvatarUrl(reel.avatar_url)
      };
    }));
    if (!isFriendProfileVisible(view, person.id)) return;
    state.viewedProfileReels = reels;
    view.querySelector("#friend-profile-reel-count").textContent = String(reels.length);
  } catch (error) {
    if (!isFriendProfileVisible(view, person.id)) return;
    state.viewedProfileReelsError = error.message || "Erreur inconnue.";
  } finally {
    if (isFriendProfileVisible(view, person.id)) {
      state.viewedProfileReelsLoading = false;
      renderFriendProfileContent(view);
    }
  }
}

function renderFriendProfileContent(view) {
  const content = view.querySelector("#friend-profile-content");
  if (!content) return;
  if (state.viewedProfileTab === "posts") {
    if (state.viewedProfilePostsLoading) {
      content.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement des photos..."))}</p>`;
    } else if (state.viewedProfilePostsError) {
      content.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les photos : ") + state.viewedProfilePostsError)}</p>`;
    } else if (!state.viewedProfilePosts.length) {
      content.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Aucune photo publiée pour le moment."))}</p>`;
    } else {
      content.innerHTML = `<div class="profile-post-grid">${state.viewedProfilePosts.map(post => `
        <div class="profile-post-tile-wrap">
          <button class="profile-post-tile" type="button" data-friend-post-id="${escapeHTML(post.id)}" aria-label="${escapeHTML(post.caption || "Publication photo")}">
            <img src="${escapeHTML(post.imageUrl)}" alt="${escapeHTML(post.caption || "Publication photo")}" loading="lazy" decoding="async">
          </button>
        </div>`).join("")}</div>`;
      content.querySelectorAll("[data-friend-post-id]").forEach(button => {
        button.onclick = () => {
          const post = state.viewedProfilePosts.find(item => item.id === button.dataset.friendPostId);
          if (post) openProfilePhotoPost(post);
        };
      });
    }
  } else if (state.viewedProfileReelsLoading) {
    content.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement des réels..."))}</p>`;
  } else if (state.viewedProfileReelsError) {
    content.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les réels : ") + state.viewedProfileReelsError)}</p>`;
  } else if (!state.viewedProfileReels.length) {
    content.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Aucun réel de vos amis pour le moment."))}</p>`;
  } else {
    content.innerHTML = `<div class="profile-own-reels">${state.viewedProfileReels.map(renderReelCard).join("")}</div>`;
    bindReelCardActions(content);
  }
  translateDom(content);
}

function personAvatar(person) {
  return person.avatarUrl || avatar(person.seed || person.name, person.bg || "d9e7db");
}

function friendActionLabel(status) {
  if (status === "friends") return "Amis";
  if (status === "outgoing") return "Demande envoyée";
  if (status === "incoming") return "Accepter";
  return "Ajouter";
}

function formatDistance(distance) {
  if (distance < 1000) return `${Math.round(distance / 10) * 10} m`;
  const kilometers = (distance / 1000).toFixed(1);
  return `${state.language === "en" ? kilometers : kilometers.replace(".", ",")} km`;
}

function nearbyProfileDistanceLabel(person) {
  if (person.locationType === "home_area") {
    if (person.distance < 500) return translateText("À proximité");
    return `${translateText("Environ")} ${formatDistance(person.distance)}`;
  }
  return formatDistance(person.distance);
}

async function updateNearbyLocation(position, refreshNearby = true) {
  state.location = {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy
  };
  let locationSaved = false;
  try {
    const { error: saveLocationError } = await supabaseClient.rpc("set_my_location", {
      p_latitude: state.location.latitude,
      p_longitude: state.location.longitude
    });
    if (saveLocationError) throw saveLocationError;
    locationSaved = true;
    if (refreshNearby) {
      const { data, error } = await supabaseClient.rpc("find_nearby_profiles", {
        p_radius_m: 2000,
        p_include_home_areas: getAge(state.birth) >= 18 && state.includeHomeAreaProfiles
      });
      if (error) throw error;
      state.nearbyProfiles = await Promise.all(data.map(async person => ({
        id: person.id,
        name: person.display_name,
        age: person.age,
        bio: person.bio,
        interests: person.interests || [],
        avatarUrl: await resolveAvatarUrl(person.avatar_url),
        distance: person.distance_m,
        bearing: person.bearing_deg,
        locationType: person.location_type,
        friendshipId: person.friendship_id,
        friendshipStatus: person.friendship_status
      })));
      state.locationStatus = "ready";
      state.locationError = "";
    }
  } catch (error) {
    if (refreshNearby) nearbyLocationError({ message: error.message });
    else console.error("Could not update background location:", error);
  }
  if (refreshNearby && state.dashboardView === "search") renderDashboardView();
  return locationSaved;
}

function nearbyLocationError(error) {
  stopNearbyWatch();
  state.location = null;
  state.nearbyProfiles = [];
  state.locationStatus = "error";
  state.locationError = error.code === 1
    ? "L’accès à la localisation a été refusé. Autorisez-la dans les paramètres du navigateur puis réessayez."
    : error.code === 2
      ? "Votre position est actuellement indisponible. Vérifiez le signal GPS ou réseau."
      : error.code === 3
        ? "Le délai de localisation est dépassé. Réessayez."
        : error.message || "Impossible d’obtenir votre position. Réessayez.";
  if (state.dashboardView === "search") renderDashboardView();
}

function scanNearby() {
  if (!navigator.geolocation) {
    nearbyLocationError({ code: 0 });
    return;
  }
  state.locationStatus = "loading";
  state.locationError = "";
  renderDashboardView();
  navigator.geolocation.getCurrentPosition(
    position => {
      updateNearbyLocation(position);
      if (state.autoScan) startNearbyWatch();
    },
    nearbyLocationError,
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
  );
}

function startNearbyWatch() {
  if (!state.autoScan || state.backgroundLocationEnabled || !state.location || state.locationWatchId !== null || !navigator.geolocation) return;
  state.locationWatchId = navigator.geolocation.watchPosition(
    updateNearbyLocation,
    nearbyLocationError,
    { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 }
  );
}

function stopNearbyWatch() {
  if (state.locationWatchId === null || !navigator.geolocation) return;
  navigator.geolocation.clearWatch(state.locationWatchId);
  state.locationWatchId = null;
}

function backgroundLocationPreferenceKey(userId = state.user && state.user.id) {
  return userId ? `munu-background-location-${userId}` : null;
}

function getCurrentDevicePosition() {
  if (!navigator.geolocation) {
    return Promise.reject(new Error(translateText("Impossible d’obtenir votre position pour la zone habituelle.")));
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      error => {
        const message = error.code === 1
          ? translateText("L’accès à la localisation a été refusé. Autorisez-la dans les paramètres du navigateur puis réessayez.")
          : error.code === 2
            ? translateText("Votre position est actuellement indisponible. Vérifiez le signal GPS ou réseau.")
            : error.code === 3
              ? translateText("Le délai de localisation est dépassé. Réessayez.")
              : translateText("Impossible d’obtenir votre position pour la zone habituelle.");
        reject(new Error(message));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

function distanceBetweenLocations(first, second) {
  const meanLatitude = (first.latitude + second.latitude) * Math.PI / 360;
  const latitudeMeters = (second.latitude - first.latitude) * 111320;
  const longitudeMeters = (second.longitude - first.longitude) * 111320 * Math.cos(meanLatitude);
  return Math.hypot(latitudeMeters, longitudeMeters);
}

function setBackgroundLocationStatus(message) {
  state.backgroundLocationStatusMessage = message;
  const status = document.querySelector("#background-location-status");
  if (status) status.textContent = message;
}

async function startBackgroundLocationTracking() {
  const plugin = nativeLocationBridge && nativeLocationBridge.backgroundGeolocation;
  const preferenceKey = backgroundLocationPreferenceKey();
  if (!isNativeMunuApp || !plugin || !state.user || !preferenceKey) {
    state.backgroundLocationEnabled = false;
    if (preferenceKey) localStorage.removeItem(preferenceKey);
    setBackgroundLocationStatus(translateText("Impossible de démarrer le suivi en arrière-plan : ")
      + translateText("Une application native est nécessaire pour le suivi en arrière-plan. Sur le site, la localisation fonctionne tant que la page est ouverte."));
    return false;
  }
  if (state.backgroundLocationWatcherId) {
    localStorage.setItem(preferenceKey, "true");
    return true;
  }
  if (state.backgroundLocationStartPromise) return state.backgroundLocationStartPromise;

  const startPromise = (async () => {
    if (nativeLocationBridge.platform === "android" && nativeLocationBridge.localNotifications) {
      let permission = await nativeLocationBridge.localNotifications.checkPermissions();
      if (permission.display !== "granted") {
        permission = await nativeLocationBridge.localNotifications.requestPermissions();
      }
      if (permission.display !== "granted") {
        throw new Error(translateText("La permission des notifications est requise pour le suivi en arrière-plan sur Android."));
      }
    }

    localStorage.setItem(preferenceKey, "true");
    state.backgroundLocationLastSyncAt = 0;
    state.backgroundLocationLastSyncedPosition = null;
    let watcherId = null;
    let permissionDenied = false;
    const id = await plugin.addWatcher({
      backgroundTitle: translateText("Munu utilise votre position pour le scan à proximité."),
      backgroundMessage: translateText("Votre position est partagée pour le scan à proximité. Désactivez-la dans les réglages ou déconnectez-vous."),
      requestPermissions: true,
      stale: false,
      distanceFilter: 0
    }, (location, error) => {
      if (error) {
        console.error("Background location watcher error:", error);
        if (error.code === "NOT_AUTHORIZED") {
          permissionDenied = true;
          state.backgroundLocationEnabled = false;
          localStorage.removeItem(preferenceKey);
          const toggle = document.querySelector("#background-location");
          if (toggle) toggle.checked = false;
          setBackgroundLocationStatus(translateText("La permission de localisation en arrière-plan a été refusée. Vérifiez les réglages de votre appareil."));
          if (watcherId) {
            if (state.backgroundLocationWatcherId === watcherId) state.backgroundLocationWatcherId = null;
            void plugin.removeWatcher({ id: watcherId }).catch(removeError => {
              console.error("Could not stop the unauthorized background location watcher:", removeError);
            });
          }
          if (state.user) {
            void supabaseClient.rpc("clear_my_location").then(({ error: clearError }) => {
              if (clearError) console.error("Could not clear location after permission was revoked:", clearError);
            }).catch(clearError => {
              console.error("Could not clear location after permission was revoked:", clearError);
            });
          }
        } else setBackgroundLocationStatus(translateText("Le suivi en arrière-plan a rencontré une erreur : ") + error.message);
        return;
      }
      if (!location || !state.user || !state.backgroundLocationEnabled) return;
      if (Number.isFinite(location.time) && Date.now() - location.time > 10 * 60 * 1000) return;
      const position = {
        coords: {
          latitude: location.latitude,
          longitude: location.longitude,
          accuracy: location.accuracy
        }
      };
      const now = Date.now();
      const currentCoordinates = { latitude: location.latitude, longitude: location.longitude };
      const movedEnough = !state.backgroundLocationLastSyncedPosition
        || distanceBetweenLocations(state.backgroundLocationLastSyncedPosition, currentCoordinates) >= BACKGROUND_LOCATION_MOVE_THRESHOLD_METERS;
      const heartbeatDue = now - state.backgroundLocationLastSyncAt >= BACKGROUND_LOCATION_HEARTBEAT_MS;
      if (!movedEnough && !heartbeatDue) return;
      state.backgroundLocationLastSyncAt = now;
      state.backgroundLocationLastSyncedPosition = currentCoordinates;
      const refreshNearby = document.visibilityState === "visible" && state.dashboardView === "search";
      void updateNearbyLocation(position, refreshNearby).then(locationSaved => {
        if (!locationSaved) state.backgroundLocationLastSyncAt = Date.now();
      });
    });
    watcherId = id;
    if (permissionDenied || !state.user || !state.backgroundLocationEnabled) {
      await plugin.removeWatcher({ id });
      return false;
    }
    state.backgroundLocationWatcherId = id;
    setBackgroundLocationStatus(translateText("Localisation en arrière-plan activée."));
    return true;
  })();

  state.backgroundLocationStartPromise = startPromise;
  try {
    return await startPromise;
  } catch (error) {
    state.backgroundLocationEnabled = false;
    localStorage.removeItem(preferenceKey);
    console.error("Could not start background location:", error);
    setBackgroundLocationStatus(translateText("Impossible de démarrer le suivi en arrière-plan : ") + error.message);
    return false;
  } finally {
    state.backgroundLocationStartPromise = null;
  }
}

async function stopBackgroundLocationTracking() {
  const plugin = nativeLocationBridge && nativeLocationBridge.backgroundGeolocation;
  if (state.backgroundLocationStartPromise) await state.backgroundLocationStartPromise;
  const watcherId = state.backgroundLocationWatcherId;
  state.backgroundLocationWatcherId = null;
  if (watcherId && plugin) {
    try {
      await plugin.removeWatcher({ id: watcherId });
    } catch (error) {
      state.backgroundLocationWatcherId = watcherId;
      if (state.user) {
        state.backgroundLocationEnabled = true;
        const preferenceKey = backgroundLocationPreferenceKey();
        if (preferenceKey) localStorage.setItem(preferenceKey, "true");
      }
      console.error("Could not stop background location:", error);
      throw error;
    }
  }
}

function notificationsView() {
  return `<header class="notifications-topbar">
      <div><h2>Notifications</h2><p>Votre activité récente</p></div>
      <div class="notification-menu-wrap">
        <button class="notification-more-btn" id="notifications-menu-toggle" type="button"
          aria-label="Options des notifications" aria-haspopup="menu" aria-expanded="false">⋯</button>
        <div class="notification-menu" id="notifications-menu" role="menu" hidden>
          <button type="button" role="menuitem" id="clear-notifications">Effacer l’historique</button>
        </div>
      </div>
    </header>
    <p class="notification-page-status" id="notifications-status" role="status"></p>
    <div class="notification-history" id="notification-history" aria-live="polite">
      <p class="scan-empty-copy">Chargement des notifications...</p>
    </div>`;
}

function bindNotificationActions(view) {
  const menuButton = view.querySelector("#notifications-menu-toggle");
  const menu = view.querySelector("#notifications-menu");
  const clearButton = view.querySelector("#clear-notifications");
  const status = view.querySelector("#notifications-status");
  menuButton.onclick = event => {
    event.stopPropagation();
    menu.hidden = !menu.hidden;
    menuButton.setAttribute("aria-expanded", String(!menu.hidden));
  };
  view.onclick = event => {
    if (!event.target.closest(".notification-menu-wrap")) closeNotificationMenus(view);
  };
  clearButton.onclick = async () => {
    menu.hidden = true;
    menuButton.setAttribute("aria-expanded", "false");
    if (!window.confirm(translateText("Effacer toutes les notifications ? Les messages et demandes d’amis ne seront pas supprimés."))) return;
    clearButton.disabled = true;
    status.textContent = "";
    try {
      const { error } = await supabaseClient.rpc("delete_my_notifications");
      if (error) throw error;
      await loadNotificationHistory(view);
    } catch (error) {
      status.textContent = translateText("Impossible d’effacer les notifications : ") + error.message;
    } finally {
      if (clearButton.isConnected) clearButton.disabled = false;
    }
  };
}

function closeNotificationMenus(container) {
  container.querySelectorAll(".notification-menu").forEach(menu => {
    menu.hidden = true;
    const button = menu.parentElement.querySelector(".notification-more-btn");
    if (button) button.setAttribute("aria-expanded", "false");
  });
}

function renderNotificationItem(notification) {
  const name = notification.display_name || translateText("Membre");
  const type = notification.event_type;
  const status = notification.friendship_status;
  let message = "";
  if (type === "friend_request") {
    message = translateText("vous a envoyé une demande d’ami.");
  } else if (type === "friend_request_accepted") {
    message = translateText("a accepté votre demande d’ami.");
  } else if (type === "friend_request_rejected") {
    message = translateText("a refusé votre demande d’ami.");
  } else if (type === "message") {
    message = translateText("vous a envoyé un message.");
  }

  const timestamp = Date.parse(notification.created_at);
  const date = Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(state.language === "en" ? "en-US" : "fr-FR", {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(new Date(timestamp))
    : "";
  const requestStatus = type === "friend_request" && status === "accepted"
    ? `<span class="notification-state">${escapeHTML(translateText("Demande d’ami acceptée"))}</span>`
    : type === "friend_request" && status === "rejected"
      ? `<span class="notification-state">${escapeHTML(translateText("Demande d’ami refusée"))}</span>`
      : "";
  const requestAction = type === "friend_request" && status === "pending" && notification.friendship_id
    ? `<button class="small-btn notification-accept-btn" type="button" data-friendship-id="${escapeHTML(notification.friendship_id)}">${escapeHTML(translateText("Accepter"))}</button>`
    : "";
  const messageAction = type === "message"
    ? `<button class="small-btn notification-open-messages" type="button">${escapeHTML(translateText("Ouvrir les messages"))}</button>`
    : "";
  return `<article class="notification-card">
      <img class="notification-avatar" src="${escapeHTML(notification.avatarUrl)}" alt="">
      <div class="notification-copy">
        <p><strong>${escapeHTML(name)}</strong> ${escapeHTML(message)}</p>
        ${date ? `<time datetime="${escapeHTML(notification.created_at)}">${escapeHTML(date)}</time>` : ""}
        ${requestStatus}
        <div class="notification-actions">${requestAction}${messageAction}</div>
        <p class="notification-action-status" role="status"></p>
      </div>
      <div class="notification-menu-wrap">
        <button class="notification-more-btn notification-item-more" type="button"
          aria-label="${escapeHTML(translateText("Options des notifications"))}" aria-haspopup="menu" aria-expanded="false">⋯</button>
        <div class="notification-menu" role="menu" hidden>
          <button class="notification-delete-btn" type="button" role="menuitem"
            data-notification-id="${escapeHTML(notification.notification_id)}">${escapeHTML(translateText("Supprimer"))}</button>
        </div>
      </div>
    </article>`;
}

async function loadNotificationHistory(view = document.querySelector("#view")) {
  const container = view && view.querySelector("#notification-history");
  if (!container) return;
  const requestId = ++state.notificationHistoryRequestId;
  container.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement des notifications..."))}</p>`;
  try {
    const notifications = [];
    let beforeCreatedAt = null;
    let beforeId = null;
    while (true) {
      const { data, error } = await supabaseClient.rpc("list_my_notifications", {
        p_limit: 500,
        p_before_created_at: beforeCreatedAt,
        p_before_id: beforeId
      });
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error(translateText("Le service de notifications a renvoyé une réponse invalide."));
      notifications.push(...data);
      if (data.length < 500) break;
      const lastNotification = data[data.length - 1];
      if (!lastNotification.created_at || !lastNotification.notification_id) {
        throw new Error(translateText("Le service de notifications a renvoyé un curseur invalide."));
      }
      beforeCreatedAt = lastNotification.created_at;
      beforeId = lastNotification.notification_id;
    }
    if (requestId !== state.notificationHistoryRequestId || !container.isConnected) return;
    if (!notifications.length) {
      container.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Aucune notification pour le moment."))}</p>`;
      return;
    }
    const avatarPromises = new Map();
    const notificationsWithAvatars = await Promise.all(notifications.map(async notification => {
      const name = notification.display_name || translateText("Membre");
      const cacheKey = notification.actor_id || name;
      if (!avatarPromises.has(cacheKey)) {
        avatarPromises.set(
          cacheKey,
          resolveAvatarUrl(notification.avatar_url).then(url => url || avatar(name))
        );
      }
      return {
        ...notification,
        display_name: name,
        avatarUrl: await avatarPromises.get(cacheKey)
      };
    }));
    if (requestId !== state.notificationHistoryRequestId || !container.isConnected) return;
    container.innerHTML = notificationsWithAvatars.map(renderNotificationItem).join("");
    container.querySelectorAll(".notification-more-btn").forEach(button => {
      button.onclick = event => {
        event.stopPropagation();
        const menu = button.parentElement.querySelector(".notification-menu");
        const shouldOpen = menu.hidden;
        closeNotificationMenus(view);
        menu.hidden = !shouldOpen;
        button.setAttribute("aria-expanded", String(shouldOpen));
      };
    });
    container.querySelectorAll(".notification-delete-btn").forEach(button => {
      button.onclick = async () => {
        const card = button.closest(".notification-card");
        const status = card.querySelector(".notification-action-status");
        if (!window.confirm(translateText("Masquer cette notification de votre historique ? Le message ou la demande ne sera pas supprimé."))) return;
        button.disabled = true;
        status.textContent = "";
        closeNotificationMenus(view);
        try {
          const { data: deleted, error } = await supabaseClient.rpc("delete_my_notification", {
            p_notification_id: button.dataset.notificationId
          });
          if (error) throw error;
          if (!deleted) throw new Error(translateText("Notification introuvable."));
          await loadNotificationHistory(view);
        } catch (error) {
          status.textContent = translateText("Impossible de supprimer la notification : ") + error.message;
          button.disabled = false;
        }
      };
    });
    container.querySelectorAll(".notification-accept-btn").forEach(button => {
      button.onclick = () => respondToFriendRequest(button.dataset.friendshipId, true);
    });
    container.querySelectorAll(".notification-open-messages").forEach(button => {
      button.onclick = () => openMessages();
    });
    container.onclick = event => {
      if (!event.target.closest(".notification-menu-wrap")) closeNotificationMenus(container);
    };
    translateDom(container);
  } catch (error) {
    if (requestId === state.notificationHistoryRequestId && container.isConnected) {
      container.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les notifications : ") + error.message)}</p>`;
    }
  }
}

function notificationPreferenceKey() {
  return `munu-notifications-${state.user.id}`;
}

function readNotificationPreferences() {
  const key = notificationPreferenceKey();
  const savedSoundStyle = localStorage.getItem(`${key}-sound-style`);
  const soundStyle = notificationSoundPresets.some(preset => preset.id === savedSoundStyle)
    ? savedSoundStyle
    : notificationSoundPresets[0].id;
  return {
    enabled: localStorage.getItem(`${key}-enabled`) === "true",
    sound: localStorage.getItem(`${key}-sound`) !== "false",
    soundStyle,
    friendRequests: localStorage.getItem(`${key}-friend-requests`) !== "false",
    messages: localStorage.getItem(`${key}-messages`) !== "false"
  };
}

function saveNotificationPreferences(preferences) {
  const key = notificationPreferenceKey();
  localStorage.setItem(`${key}-enabled`, String(preferences.enabled));
  localStorage.setItem(`${key}-sound`, String(preferences.sound));
  localStorage.setItem(`${key}-sound-style`, preferences.soundStyle);
  localStorage.setItem(`${key}-friend-requests`, String(preferences.friendRequests));
  localStorage.setItem(`${key}-messages`, String(preferences.messages));
}

function getNotificationAudioContext() {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextConstructor) return null;
  if (!notificationAudioContext || notificationAudioContext.state === "closed") {
    notificationAudioContext = new AudioContextConstructor();
  }
  return notificationAudioContext;
}

function unlockNotificationAudio() {
  const context = getNotificationAudioContext();
  if (context && context.state === "suspended") {
    void context.resume().catch(error => console.error("Could not resume notification audio:", error));
  }
}

function playNotificationTone(context, soundStyle) {
  const preset = notificationSoundPresets.find(item => item.id === soundStyle) || notificationSoundPresets[0];
  const startTime = context.currentTime;
  preset.frequencies.forEach((frequency, index) => {
    const noteStart = startTime + index * preset.interval;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = preset.waveform;
    oscillator.frequency.setValueAtTime(frequency, noteStart);
    gain.gain.setValueAtTime(0.0001, noteStart);
    gain.gain.exponentialRampToValueAtTime(preset.volume, noteStart + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + preset.duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(noteStart);
    oscillator.stop(noteStart + preset.duration + 0.01);
  });
}

function playNotificationSound(type, preview = false) {
  const preferences = readNotificationPreferences();
  if (document.hidden || (!preview && (!preferences.sound || !preferences[type]))) return;
  const context = getNotificationAudioContext();
  if (!context) {
    console.warn("Web Audio is not supported; notification sound could not be played.");
    return;
  }
  if (context.state !== "running") {
    void context.resume()
      .then(() => {
        if (!document.hidden) playNotificationTone(context, preferences.soundStyle);
      })
      .catch(error => console.error("Could not play notification sound:", error));
    return;
  }
  playNotificationTone(context, preferences.soundStyle);
}

function showSystemNotification(type) {
  const preferences = readNotificationPreferences();
  if (!preferences[type]) return;
  if (!document.hidden) playNotificationSound(type);
  if (typeof Notification === "undefined" || !window.isSecureContext ||
      !preferences.enabled || !document.hidden || Notification.permission !== "granted") return;

  const isFriendRequest = type === "friendRequests";
  const notification = new Notification(translateText(isFriendRequest ? "Nouvelle demande d’ami" : "Nouveau message"), {
    body: translateText(isFriendRequest ? "Vous avez reçu une nouvelle demande d’ami." : "Vous avez reçu un nouveau message."),
    tag: `munu-${type}`
  });
  notification.onclick = () => {
    window.focus();
    if (isFriendRequest) {
      state.dashboardView = "notifications";
      renderDashboardView();
    } else {
      openMessages();
    }
    notification.close();
  };
}

function startNotificationListener() {
  if (!state.user || !supabaseClient || state.notificationChannel) return;

  state.notificationChannel = supabaseClient
    .channel(`munu-notifications-${state.user.id}`)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "friendships",
      filter: `addressee_id=eq.${state.user.id}`
    }, event => {
      if (event.new && event.new.status === "pending") showSystemNotification("friendRequests");
    })
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "messages"
    }, event => {
      if (event.new.sender_id !== state.user.id) {
        if (String(state.activeConversationId) === String(event.new.conversation_id)) {
          void markConversationRead(event.new.conversation_id).then(() => refreshMessagesUnreadBadge());
        } else {
          showSystemNotification("messages");
          void refreshMessagesUnreadBadge();
        }
      } else {
        void refreshMessagesUnreadBadge();
      }
    })
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "user_notifications",
      filter: `user_id=eq.${state.user.id}`
    }, () => {
      if (state.dashboardView === "notifications") {
        loadNotificationHistory(document.querySelector("#view"));
      }
    })
    .subscribe((status, error) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.error("Notification subscription failed:", error || status);
      }
    });
}

function stopNotificationListener() {
  if (!state.notificationChannel || !supabaseClient) return;
  supabaseClient.removeChannel(state.notificationChannel);
  state.notificationChannel = null;
}

function startFriendPhotoFeedListener() {
  if (!state.user || !supabaseClient || state.friendPhotoFeedChannel) return;
  state.friendPhotoFeedChannel = supabaseClient
    .channel(`munu-friend-photo-feed-${state.user.id}`)
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "photo_posts"
    }, event => {
      if (!event.new || event.new.user_id === state.user.id || state.dashboardView !== "menu") return;
      const view = document.querySelector("#view");
      if (view && view.querySelector("#news-friend-posts")) void refreshFriendPhotoPosts(view);
    })
    .subscribe((status, error) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.error("Friend photo feed subscription failed:", error || status);
      }
    });
}

function stopFriendPhotoFeedListener() {
  if (!state.friendPhotoFeedChannel || !supabaseClient) return;
  supabaseClient.removeChannel(state.friendPhotoFeedChannel);
  state.friendPhotoFeedChannel = null;
}

async function sendFriendRequest(profileId) {
  const profile = state.nearbyProfiles.find(person => person.id === profileId);
  if (profile && profile.locationType === "home_area") {
    try {
      const position = await getCurrentDevicePosition();
      const { error: locationError } = await supabaseClient.rpc("set_my_location", {
        p_latitude: position.coords.latitude,
        p_longitude: position.coords.longitude
      });
      if (locationError) throw locationError;
      state.location = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy
      };
    } catch (error) {
      alert(translateText("Impossible d’actualiser votre position avant d’envoyer la demande : ") + error.message);
      return;
    }
  }
  const { error } = await supabaseClient.rpc("send_friend_request", { p_target_id: profileId });
  if (error) {
    alert(translateText("Impossible d’envoyer la demande : ") + error.message);
    return;
  }
  if (profile) profile.friendshipStatus = "outgoing";
  renderDashboardView();
}

async function respondToFriendRequest(friendshipId, accepted) {
  const { error } = await supabaseClient.rpc("respond_to_friend_request", {
    p_friendship_id: friendshipId,
    p_accept: accepted
  });
  if (error) {
    alert(translateText("Impossible de traiter cette demande : ") + error.message);
    return;
  }
  const { data: friendCount, error: countError } = await supabaseClient.rpc("get_my_friend_count");
  if (countError) {
    alert(translateText("Impossible d’actualiser le nombre d’amis : ") + countError.message);
    return;
  }
  state.friendCount = friendCount || 0;
  if (state.dashboardView === "notifications") loadNotificationHistory(document.querySelector("#view"));
  if (state.dashboardView === "search") scanNearby();
  if (state.dashboardView === "profile") renderDashboardView();
}

function reelsView() {
  return `<div class="view-title"><h2>Les Réels</h2><span>Vos amis</span></div>
    <section class="reel-composer">
      <h3>Publier un réel</h3>
      <p>Vos amis acceptés peuvent voir vos réels.</p>
      <p class="reel-upload-hint" id="reel-upload-hint" role="status" hidden></p>
      <div class="reel-file-row">
        <button class="reel-upload-control" id="choose-reel-video" type="button">
          <span class="reel-upload-icon" aria-hidden="true">+</span>
          <span id="reel-file-action">Ajouter une vidéo</span>
        </button>
        <span id="reel-file-name" hidden></span>
        <input id="reel-file" type="file" accept="video/mp4,video/webm" hidden>
      </div>
      <div id="reel-caption-field" hidden>
        <textarea id="reel-caption" maxlength="300" placeholder="Ajouter une légende..."></textarea>
      </div>
      <button class="primary-btn" id="publish-reel" type="button" disabled hidden>Partager le réel</button>
      <p class="reel-status" id="reel-publish-status" role="status"></p>
    </section>
    <div class="reels-feed" id="reels-feed"><p class="scan-empty-copy">Chargement des réels...</p></div>`;
}

function bindReelComposer(view) {
  const fileInput = view.querySelector("#reel-file");
  const chooseButton = view.querySelector("#choose-reel-video");
  const fileAction = view.querySelector("#reel-file-action");
  const fileName = view.querySelector("#reel-file-name");
  const uploadHint = view.querySelector("#reel-upload-hint");
  const captionField = view.querySelector("#reel-caption-field");
  const publishButton = view.querySelector("#publish-reel");
  const captionInput = view.querySelector("#reel-caption");
  const status = view.querySelector("#reel-publish-status");
  let selectedFile = null;
  let selectionVersion = 0;
  let hintTimeout = null;

  chooseButton.onclick = () => fileInput.click();
  fileInput.onchange = async () => {
    const currentSelection = ++selectionVersion;
    selectedFile = fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
    const hasFile = Boolean(selectedFile);
    fileName.hidden = !hasFile;
    fileName.textContent = hasFile ? selectedFile.name : "";
    fileAction.textContent = translateText(hasFile ? "Changer la vidéo" : "Ajouter une vidéo");
    captionField.hidden = true;
    publishButton.hidden = true;
    publishButton.disabled = true;
    status.textContent = "";
    uploadHint.hidden = true;
    uploadHint.textContent = "";
    if (hintTimeout) {
      clearTimeout(hintTimeout);
      hintTimeout = null;
    }
    if (!selectedFile) return;

    try {
      if (!["video/mp4", "video/webm"].includes(selectedFile.type)) {
        throw new Error(translateText("Formats acceptés : MP4 ou WebM."));
      }
      if (selectedFile.size > 50 * 1024 * 1024) {
        throw new Error(translateText("La vidéo doit faire 50 Mo maximum."));
      }
      const duration = await getVideoDuration(selectedFile);
      if (currentSelection !== selectionVersion) return;
      if (!Number.isFinite(duration) || duration < 1 || duration > 60) {
        throw new Error(translateText("La vidéo doit durer entre 1 et 60 secondes."));
      }
      captionField.hidden = false;
      publishButton.hidden = false;
      publishButton.disabled = false;
    } catch (error) {
      if (currentSelection !== selectionVersion) return;
      selectedFile = null;
      fileInput.value = "";
      fileName.textContent = "";
      fileName.hidden = true;
      fileAction.textContent = translateText("Ajouter une vidéo");
      uploadHint.textContent = error.message;
      uploadHint.hidden = false;
      hintTimeout = window.setTimeout(() => {
        uploadHint.textContent = "";
        uploadHint.hidden = true;
        hintTimeout = null;
      }, 4000);
    }
  };
  publishButton.onclick = async () => {
    status.textContent = "";
    if (!selectedFile) {
      status.textContent = translateText("Aucune vidéo sélectionnée");
      return;
    }

    publishButton.disabled = true;
    publishButton.textContent = translateText("Publication en cours...");
    try {
      const file = selectedFile;
      if (!["video/mp4", "video/webm"].includes(file.type)) {
        throw new Error(translateText("Formats acceptés : MP4 ou WebM."));
      }
      if (file.size > 50 * 1024 * 1024) {
        throw new Error(translateText("La vidéo doit faire 50 Mo maximum."));
      }
      const duration = await getVideoDuration(file);
      if (!Number.isFinite(duration) || duration < 1 || duration > 60) {
        throw new Error(translateText("La vidéo doit durer entre 1 et 60 secondes."));
      }
      if (!supabaseClient || !state.user) {
        throw new Error("Vous devez être connecté à Munu.");
      }

      const extension = file.type === "video/webm" ? "webm" : "mp4";
      const path = `${state.user.id}/${createReelToken()}.${extension}`;
      const { data: uploaded, error: uploadError } = await supabaseClient.storage
        .from("munu-reels")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;

      const { error: insertError } = await supabaseClient.from("reels").insert({
        user_id: state.user.id,
        video_path: uploaded.path,
        caption: captionInput.value.trim()
      });
      if (insertError) {
        const { error: cleanupError } = await supabaseClient.storage
          .from("munu-reels")
          .remove([uploaded.path]);
        if (cleanupError) {
          throw new Error(`${insertError.message} — le fichier vidéo temporaire n’a pas pu être supprimé : ${cleanupError.message}`);
        }
        throw insertError;
      }

      showMediaExpiryNotice();
      selectedFile = null;
      fileInput.value = "";
      fileName.textContent = "";
      fileName.hidden = true;
      fileAction.textContent = translateText("Ajouter une vidéo");
      captionField.hidden = true;
      publishButton.hidden = true;
      captionInput.value = "";
      await loadReels(view);
    } catch (error) {
      status.textContent = translateText("Impossible de publier ce réel : ") + error.message;
    } finally {
      if (publishButton.isConnected) {
        publishButton.textContent = translateText("Partager le réel");
        publishButton.disabled = !selectedFile;
      }
    }
  };
}

function getVideoDuration(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const objectUrl = URL.createObjectURL(file);
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(video.duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(translateText("Impossible de lire la durée de cette vidéo.")));
    };
    video.src = objectUrl;
  });
}

function createReelToken() {
  if (!window.crypto || !window.crypto.getRandomValues) {
    throw new Error(translateText("Votre navigateur ne prend pas en charge les téléversements sécurisés."));
  }
  if (typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function loadReels(view = document.querySelector("#view")) {
  const feed = view && view.querySelector("#reels-feed");
  if (!feed) return;
  feed.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement des réels..."))}</p>`;
  if (!supabaseClient || !state.user) {
    feed.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les réels : ") + "Vous devez être connecté à Munu.")}</p>`;
    return;
  }

  try {
    const { data, error } = await supabaseClient.rpc("list_my_reels", { p_limit: 30 });
    if (error) throw error;
    const reels = await Promise.all((data || []).map(async reel => {
      const { data: signedVideo, error: videoError } = await supabaseClient.storage
        .from("munu-reels")
        .createSignedUrl(reel.video_path, 3600);
      if (videoError) throw videoError;
      return {
        ...reel,
        videoUrl: signedVideo.signedUrl,
        avatarUrl: await resolveAvatarUrl(reel.avatar_url)
      };
    }));
    if (!feed.isConnected) return;
    if (!reels.length) {
      feed.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Aucun réel de vos amis pour le moment."))}</p>`;
      return;
    }
    feed.innerHTML = reels.map(renderReelCard).join("");
    translateDom(feed);
    bindReelCardActions(feed);
  } catch (error) {
    if (feed.isConnected) {
      feed.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les réels : ") + error.message)}</p>`;
    }
  }
}

function renderReelCard(reel) {
  const name = reel.display_name || "Membre";
  const isOwner = Boolean(state.user && typeof reel.user_id === "string" &&
    reel.user_id.toLowerCase() === String(state.user.id).toLowerCase());
  const avatarMarkup = reel.avatarUrl
    ? `<img class="reel-avatar" src="${escapeHTML(reel.avatarUrl)}" alt="">`
    : `<span class="reel-avatar reel-avatar-initial">${escapeHTML(name.slice(0, 1).toUpperCase())}</span>`;
  const date = new Date(reel.created_at).toLocaleString(state.language === "en" ? "en-US" : "fr-FR", {
    dateStyle: "short",
    timeStyle: "short"
  });
  return `<article class="reel-card" data-reel-id="${escapeHTML(reel.reel_id)}"
      data-media-kind="reel" data-media-id="${escapeHTML(reel.reel_id)}"
      data-video-path="${escapeHTML(reel.video_path || "")}">
      <video class="reel-video" src="${escapeHTML(reel.videoUrl)}" controls playsinline preload="metadata"></video>
      <div class="reel-info">
        <div class="reel-user">${avatarMarkup}<div><strong>${escapeHTML(name)}</strong><span>${escapeHTML(date)}</span></div>
          ${isOwner ? `<div class="media-more-wrap">
            <button class="media-more-btn" type="button" aria-label="Options du réel" aria-expanded="false">⋯</button>
            <div class="media-more-menu" role="menu" hidden>
              <button class="media-delete-btn" type="button" role="menuitem">Supprimer</button>
            </div>
          </div>` : ""}
        </div>
        ${reel.caption ? `<p class="reel-caption-text">${escapeHTML(reel.caption)}</p>` : ""}
        <div class="reel-actions">
          <button class="reel-like-btn ${reel.liked_by_me ? "is-liked" : ""}" type="button"
            data-reel-id="${escapeHTML(reel.reel_id)}" data-count="${reel.like_count}" data-liked="${reel.liked_by_me}"
            aria-pressed="${reel.liked_by_me}" aria-label="${reel.liked_by_me ? "Retirer le j’aime" : "J’aime"}">
            <span class="reel-heart" aria-hidden="true">♥</span><span class="reel-like-count">${reel.like_count}</span>
            <span class="reel-like-label">${reel.liked_by_me ? "Retirer le j’aime" : "J’aime"}</span>
          </button>
          <button class="reel-comments-toggle" type="button" data-reel-id="${escapeHTML(reel.reel_id)}"
            data-count="${reel.comment_count}" aria-expanded="false">
            <span aria-hidden="true">◯</span><span class="reel-comment-count">${reel.comment_count}</span>
            <span>Commenter</span>
          </button>
        </div>
        <p class="reel-card-status" role="status"></p>
        <section class="reel-comments" hidden></section>
      </div>
    </article>`;
}

function bindReelCardActions(feed) {
  bindMediaOverflowMenus(feed);
  feed.querySelectorAll(".reel-like-btn").forEach(button => {
    button.onclick = () => toggleReelLike(button);
  });
  feed.querySelectorAll(".reel-comments-toggle").forEach(button => {
    button.onclick = () => toggleReelComments(button);
  });
}

async function toggleReelLike(button) {
  const reelId = button.dataset.reelId;
  const card = button.closest(".reel-card");
  const status = card.querySelector(".reel-card-status");
  const wasLiked = button.dataset.liked === "true";
  button.disabled = true;
  status.textContent = "";
  try {
    const query = supabaseClient.from("reel_likes");
    const result = wasLiked
      ? await query.delete().eq("reel_id", reelId).eq("user_id", state.user.id)
      : await query.insert({ reel_id: reelId, user_id: state.user.id });
    if (result.error) throw result.error;
    const liked = !wasLiked;
    const count = Math.max(0, Number(button.dataset.count) + (liked ? 1 : -1));
    button.dataset.liked = String(liked);
    button.dataset.count = String(count);
    button.setAttribute("aria-pressed", String(liked));
    button.setAttribute("aria-label", translateText(liked ? "Retirer le j’aime" : "J’aime"));
    button.classList.toggle("is-liked", liked);
    button.querySelector(".reel-like-count").textContent = String(count);
    button.querySelector(".reel-like-label").textContent = translateText(liked ? "Retirer le j’aime" : "J’aime");
  } catch (error) {
    status.textContent = translateText("Impossible de modifier le j’aime : ") + error.message;
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function toggleReelComments(button) {
  const card = button.closest(".reel-card");
  const panel = card.querySelector(".reel-comments");
  const isOpen = !panel.hidden;
  panel.hidden = isOpen;
  button.setAttribute("aria-expanded", String(!isOpen));
  if (!isOpen && panel.dataset.loaded !== "true") {
    await loadReelComments(button.dataset.reelId, panel);
  }
}

async function loadReelComments(reelId, panel) {
  panel.dataset.loaded = "false";
  panel.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement des commentaires..."))}</p>`;
  try {
    const { data, error } = await supabaseClient.rpc("list_reel_comments", { p_reel_id: reelId });
    if (error) throw error;
    const comments = await Promise.all((data || []).map(async comment => ({
      ...comment,
      avatarUrl: await resolveAvatarUrl(comment.avatar_url)
    })));
    const commentMarkup = comments.length
      ? comments.map(comment => {
        const name = comment.display_name || "Membre";
        const avatarMarkup = comment.avatarUrl
          ? `<img class="reel-comment-avatar" src="${escapeHTML(comment.avatarUrl)}" alt="">`
          : `<span class="reel-comment-avatar reel-avatar-initial">${escapeHTML(name.slice(0, 1).toUpperCase())}</span>`;
        return `<div class="reel-comment">${avatarMarkup}<p><strong>${escapeHTML(name)}</strong> ${escapeHTML(comment.body)}</p></div>`;
      }).join("")
      : `<p class="scan-empty-copy">${escapeHTML(translateText("Aucun commentaire pour le moment."))}</p>`;
    panel.innerHTML = `${commentMarkup}
      <form class="reel-comment-form" data-reel-id="${escapeHTML(reelId)}">
        <input maxlength="500" placeholder="Écrire un commentaire..." required>
        <button class="small-btn" type="submit">Envoyer</button>
      </form>
      <p class="reel-comment-status" role="status"></p>`;
    panel.dataset.loaded = "true";
    translateDom(panel);
    panel.querySelector(".reel-comment-form").onsubmit = async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const input = form.querySelector("input");
      const body = input.value.trim();
      const submit = form.querySelector("button");
      const status = panel.querySelector(".reel-comment-status");
      if (!body) return;
      submit.disabled = true;
      status.textContent = "";
      try {
        const { error: insertError } = await supabaseClient.from("reel_comments").insert({
          reel_id: reelId,
          user_id: state.user.id,
          body
        });
        if (insertError) throw insertError;
        const toggle = panel.closest(".reel-card").querySelector(".reel-comments-toggle");
        const count = Number(toggle.dataset.count) + 1;
        toggle.dataset.count = String(count);
        toggle.querySelector(".reel-comment-count").textContent = String(count);
        await loadReelComments(reelId, panel);
      } catch (error) {
        status.textContent = translateText("Impossible d’ajouter le commentaire : ") + error.message;
      } finally {
        if (submit.isConnected) submit.disabled = false;
      }
    };
  } catch (error) {
    panel.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les commentaires : ") + error.message)}</p>`;
  }
}

function profileView() {
  const name = escapeHTML(state.profileName);
  const bio = escapeHTML(state.profileBio);
  return `<div class="profile-topbar">
      <div class="profile-top-actions">
        <button class="profile-tool-btn" id="profile-settings" type="button" aria-label="Paramètres du profil">${icon("menu", 24)}</button>
      </div>
    </div>
    <section class="munu-profile">
      <div class="profile-overview">
        <div class="profile-overview-info">
          <strong class="profile-username">${name.toLowerCase().replace(/\s+/g, "_")}</strong>
          <div class="profile-stats">
            <div class="profile-stat"><strong class="profile-post-count">—</strong><span>publications</span></div>
            <button class="profile-stat profile-friends-stat" id="profile-friends" type="button" aria-label="Voir mes amis">
              <strong>${state.friendCount}</strong><span>amis</span>
            </button>
          </div>
        </div>
        <div class="profile-avatar-wrap"><img src="${escapeHTML(profilePhoto())}" alt="Photo de ${name}"></div>
      </div>
      <div class="profile-bio">
        <p>${bio}</p>
        <span class="profile-display-name">${name}, ${state.birth ? getAge(state.birth) : 26} ans</span>
      </div>
      <div class="profile-tabs" role="tablist" aria-label="Publications du profil">
        <button type="button" role="tab" data-profile-tab="posts" aria-controls="profile-content" aria-selected="${state.profileTab === "posts"}" class="${state.profileTab === "posts" ? "active" : ""}" aria-label="Publications">${icon("grid", 21)}</button>
        <button type="button" role="tab" data-profile-tab="reels" aria-controls="profile-content" aria-selected="${state.profileTab === "reels"}" class="${state.profileTab === "reels" ? "active" : ""}" aria-label="Réels">${icon("reels", 21)}</button>
      </div>
      <div class="profile-content" id="profile-content" role="tabpanel" aria-live="polite"></div>
      <button class="profile-publish-action" id="profile-publish-photo" type="button"><span aria-hidden="true">+</span> Publier une photo</button>
    </section>`;
}

function friendsListView() {
  return `<div class="view-title friend-list-header">
      <button class="friend-profile-back" id="friends-back" type="button" aria-label="Retour au profil">‹</button>
      <h2>Mes amis</h2>
      <span>${state.friendCount}</span>
    </div>
    <div class="friends-list" id="friends-list" aria-live="polite">
      <p class="scan-empty-copy">Chargement de vos amis...</p>
    </div>`;
}

async function loadFriendsList(view) {
  const container = view.querySelector("#friends-list");
  if (!container) return;
  if (!supabaseClient || !state.user) {
    container.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger vos amis : ") + "Vous devez être connecté à Munu.")}</p>`;
    return;
  }

  try {
    const { data, error } = await supabaseClient.rpc("list_my_friends");
    if (error) throw error;
    const friends = await Promise.all((data || []).map(async friend => {
      const name = friend.display_name || translateText("Membre");
      return {
        ...friend,
        name,
        avatarUrl: await resolveAvatarUrl(friend.avatar_url) || avatar(name)
      };
    }));
    if (!container.isConnected) return;
    if (!friends.length) {
      container.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Aucun ami pour le moment."))}</p>`;
      return;
    }

    container.innerHTML = friends.map(friend => `
      <button class="friend-list-item" type="button" data-friend-user-id="${escapeHTML(friend.user_id)}"
        aria-label="${escapeHTML(translateText("Voir le profil de"))} ${escapeHTML(friend.name)}">
        <img src="${escapeHTML(friend.avatarUrl)}" alt="">
        <strong>${escapeHTML(friend.name)}</strong>
        <span aria-hidden="true">›</span>
      </button>`).join("");
    container.querySelectorAll(".friend-list-item").forEach(button => {
      button.onclick = () => {
        const friend = friends.find(item => String(item.user_id) === button.dataset.friendUserId);
        if (!friend) return;
        openFriendProfile({
          id: friend.user_id,
          name: friend.name,
          avatarUrl: friend.avatarUrl,
          seed: friend.name,
          friendshipStatus: "friends",
          interests: []
        });
      };
    });
  } catch (error) {
    if (!container.isConnected) return;
    container.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger vos amis : ") + error.message)}</p>`;
  }
}

function bindProfileActions(view) {
  view.querySelector("#profile-friends").onclick = () => {
    state.dashboardView = "friends";
    renderDashboardView();
  };
  view.querySelector("#profile-settings").onclick = openProfileSettings;
  view.querySelector("#profile-publish-photo").onclick = () => openPhotoPostComposer(view);
  view.querySelectorAll("[data-profile-tab]").forEach(button => {
    button.onclick = () => selectProfileTab(view, button.dataset.profileTab);
  });
}

function selectProfileTab(view, tab, scrollToContent = false) {
  state.profileTab = tab;
  view.querySelectorAll("[data-profile-tab]").forEach(button => {
    const isActive = button.dataset.profileTab === tab;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-selected", String(isActive));
  });
  const content = view.querySelector("#profile-content");
  if (content) renderProfileContent(content);
  if (scrollToContent && content) content.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderProfileContent(content) {
  if (state.profileTab === "posts") {
    if (state.profilePostsLoading) {
      content.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement de vos photos..."))}</p>`;
    } else if (state.profilePostsError) {
      content.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les photos : ") + state.profilePostsError)}</p>`;
    } else if (!state.profilePosts.length) {
      content.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Aucune photo publiée pour le moment."))}</p>`;
    } else {
      content.innerHTML = `<div class="profile-post-grid">${state.profilePosts.map(post => `
        <div class="profile-post-tile-wrap" data-media-kind="photo" data-media-id="${escapeHTML(post.id)}">
          <button class="profile-post-tile" type="button" data-post-id="${escapeHTML(post.id)}" aria-label="${escapeHTML(post.caption || "Publication photo")}">
            <img src="${escapeHTML(post.imageUrl)}" alt="${escapeHTML(post.caption || "Publication photo")}" loading="lazy" decoding="async">
          </button>
          <div class="media-more-wrap">
            <button class="media-more-btn" type="button" aria-label="Options de la publication" aria-expanded="false">⋯</button>
            <div class="media-more-menu" role="menu" hidden>
              <button class="media-delete-btn" type="button" role="menuitem">Supprimer</button>
            </div>
          </div>
          <p class="media-delete-status" role="status"></p>
        </div>`).join("")}</div>`;
      content.querySelectorAll(".profile-post-tile").forEach(button => {
        button.onclick = () => {
          const post = state.profilePosts.find(item => item.id === button.dataset.postId);
          if (post) openProfilePhotoPost(post);
        };
      });
      bindMediaOverflowMenus(content);
    }
  } else if (state.profileReelsLoading) {
    content.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Chargement de vos réels..."))}</p>`;
  } else if (state.profileReelsError) {
    content.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger les réels : ") + state.profileReelsError)}</p>`;
  } else if (!state.profileReels.length) {
    content.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Vous n’avez publié aucun réel pour le moment."))}</p>`;
  } else {
    content.innerHTML = `<div class="profile-own-reels">${state.profileReels.map(renderReelCard).join("")}</div>`;
    bindReelCardActions(content);
  }
  translateDom(content);
}

async function loadProfilePosts(view) {
  const content = view.querySelector("#profile-content");
  if (!content) return;
  state.profilePostsLoading = true;
  state.profilePostsError = "";
  renderProfileContent(content);

  try {
    if (!supabaseClient || !state.user) throw new Error("Vous devez être connecté à Munu.");
    const { data, error } = await supabaseClient
      .from("photo_posts")
      .select("id, image_path, caption, created_at")
      .eq("user_id", state.user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    const profilePosts = await Promise.all((data || []).map(async post => {
      const { data: signedImage, error: imageError } = await supabaseClient.storage
        .from("munu-photo-posts")
        .createSignedUrl(post.image_path, 3600);
      if (imageError) throw imageError;
      return { ...post, imageUrl: signedImage.signedUrl };
    }));
    if (!view.isConnected) return;
    state.profilePosts = profilePosts;
    state.profilePostsLoading = false;
    const count = view.querySelector(".profile-post-count");
    if (count) count.textContent = String(profilePosts.length);
    renderProfileContent(content);
  } catch (error) {
    if (!view.isConnected) return;
    state.profilePostsLoading = false;
    state.profilePostsError = error.message || "Erreur inconnue.";
    const count = view.querySelector(".profile-post-count");
    if (count) count.textContent = "—";
    renderProfileContent(content);
  }
}

async function loadProfileReels(view) {
  const content = view.querySelector("#profile-content");
  if (!content) return;
  state.profileReelsLoading = true;
  state.profileReelsError = "";
  renderProfileContent(content);

  try {
    if (!supabaseClient || !state.user) throw new Error("Vous devez être connecté à Munu.");
    const { data, error } = await supabaseClient.rpc("list_my_reels", { p_limit: 50 });
    if (error) throw error;
    const ownReels = (data || []).filter(reel =>
      typeof reel.user_id === "string" && reel.user_id.toLowerCase() === state.user.id.toLowerCase()
    );
    const profileReels = await Promise.all(ownReels.map(async reel => {
      const { data: signedVideo, error: videoError } = await supabaseClient.storage
        .from("munu-reels")
        .createSignedUrl(reel.video_path, 3600);
      if (videoError) throw videoError;
      return {
        ...reel,
        videoUrl: signedVideo.signedUrl,
        avatarUrl: await resolveAvatarUrl(reel.avatar_url)
      };
    }));
    if (!view.isConnected) return;
    state.profileReels = profileReels;
    state.profileReelsLoading = false;
    renderProfileContent(content);
  } catch (error) {
    if (!view.isConnected) return;
    state.profileReelsLoading = false;
    state.profileReelsError = error.message || "Erreur inconnue.";
    renderProfileContent(content);
  }
}

function openPhotoPostComposer(view) {
  const modal = createModal("Publier une photo", `
    <form class="photo-post-form" id="photo-post-form">
      <p class="photo-post-intro">Votre photo sera publiée sur votre profil.</p>
      <label class="photo-post-picker" for="photo-post-file">
        <span aria-hidden="true">＋</span><strong>Choisir une image</strong>
      </label>
      <input class="photo-post-file" id="photo-post-file" type="file" accept="image/jpeg,image/png,image/webp">
      <div class="photo-post-preview" id="photo-post-preview" hidden>
        <img id="photo-post-preview-image" alt="Aperçu de la photo">
      </div>
      <textarea id="photo-post-caption" maxlength="300" rows="3" placeholder="Légende facultative..."></textarea>
      <p class="photo-post-error" id="photo-post-error" role="alert"></p>
      <button class="primary-btn" id="photo-post-submit" type="submit" disabled>Publier</button>
    </form>`);
  const form = modal.querySelector("#photo-post-form");
  const fileInput = form.querySelector("#photo-post-file");
  const preview = form.querySelector("#photo-post-preview");
  const previewImage = form.querySelector("#photo-post-preview-image");
  const error = form.querySelector("#photo-post-error");
  const submit = form.querySelector("#photo-post-submit");
  let selectedFile = null;
  let previewUrl = "";
  const clearPreviewUrl = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = "";
  };
  modal.querySelector(".modal-close").addEventListener("click", clearPreviewUrl);
  modal.addEventListener("click", event => {
    if (event.target === modal) clearPreviewUrl();
  });

  fileInput.onchange = () => {
    selectedFile = fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
    error.textContent = "";
    clearPreviewUrl();
    preview.hidden = true;
    submit.disabled = true;
    if (!selectedFile) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(selectedFile.type)) {
      error.textContent = translateText("Formats acceptés : JPG, PNG ou WebP.");
      fileInput.value = "";
      selectedFile = null;
      return;
    }
    if (selectedFile.size > 5 * 1024 * 1024) {
      error.textContent = translateText("La photo doit faire 5 Mo maximum.");
      fileInput.value = "";
      selectedFile = null;
      return;
    }
    previewUrl = URL.createObjectURL(selectedFile);
    previewImage.src = previewUrl;
    preview.hidden = false;
    submit.disabled = false;
  };

  form.onsubmit = async event => {
    event.preventDefault();
    error.textContent = "";
    if (!selectedFile) {
      error.textContent = translateText("Choisir une image");
      return;
    }
    submit.disabled = true;
    submit.textContent = translateText("Publication en cours...");
    let uploadedPath = "";
    try {
      if (!supabaseClient || !state.user) throw new Error("Vous devez être connecté à Munu.");
      const file = selectedFile;
      const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      uploadedPath = `${state.user.id}/${createReelToken()}.${extension}`;
      const { error: uploadError } = await supabaseClient.storage
        .from("munu-photo-posts")
        .upload(uploadedPath, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;

      const { error: insertError } = await supabaseClient.from("photo_posts").insert({
        user_id: state.user.id,
        image_path: uploadedPath,
        caption: form.querySelector("#photo-post-caption").value.trim()
      });
      if (insertError) {
        const { error: cleanupError } = await supabaseClient.storage
          .from("munu-photo-posts")
          .remove([uploadedPath]);
        if (cleanupError) {
          throw new Error(`${insertError.message} — le fichier photo temporaire n’a pas pu être supprimé : ${cleanupError.message}`);
        }
        throw insertError;
      }

      showMediaExpiryNotice();
      modal.remove();
      clearPreviewUrl();
      state.profileTab = "posts";
      selectProfileTab(view, "posts");
      loadProfilePosts(view);
    } catch (publishError) {
      error.textContent = translateText("Impossible de publier la photo : ") + publishError.message;
      submit.disabled = false;
      submit.textContent = translateText("Publier");
    }
  };
}

function openProfilePhotoPost(post) {
  const publishedAt = Date.parse(post.created_at);
  const publishedDate = Number.isFinite(publishedAt)
    ? new Date(publishedAt).toLocaleString(state.language === "en" ? "en-US" : "fr-FR", {
      dateStyle: "medium",
      timeStyle: "short"
    })
    : "";
  createModal("Publication photo", `
    <div class="photo-post-detail">
      <img class="photo-post-detail-image" src="${escapeHTML(post.imageUrl)}" alt="${escapeHTML(post.caption || "Publication photo")}">
      ${post.caption ? `<p>${escapeHTML(post.caption)}</p>` : ""}
      ${publishedDate ? `<small>${escapeHTML(publishedDate)}</small>` : ""}
    </div>`);
}

function createModal(title, content) {
  const modal = document.createElement("div");
  const safeTitle = escapeHTML(title);
  modal.className = "modal-backdrop";
  modal.innerHTML = `<section class="modal profile-modal" role="dialog" aria-modal="true" aria-label="${safeTitle}">
    <div class="modal-grip"></div>
    <div class="modal-heading"><h2>${safeTitle}</h2><button class="modal-close" aria-label="Fermer">×</button></div>
    ${content}
  </section>`;
  modal.onclick = event => { if (event.target === modal) modal.remove(); };
  modal.querySelector(".modal-close").onclick = () => modal.remove();
  document.body.appendChild(modal);
  translateDom(modal);
  return modal;
}

function openProfileEditor() {
  const modal = createModal("Modifier le profil", `
    <form id="profile-edit-form" class="profile-form">
      <div class="profile-photo-editor">
        <img id="photo-preview" src="${escapeHTML(profilePhoto())}" alt="Aperçu de la photo de profil">
        <div class="photo-editor-controls">
          <div class="photo-source-options">
            <label><input type="radio" name="photoSource" value="avatar" ${state.profilePhotoType === "avatar" ? "checked" : ""}><span>Avatar</span></label>
            <label><input type="radio" name="photoSource" value="image" ${state.profilePhotoType === "image" ? "checked" : ""}><span>Image</span></label>
          </div>
          <div class="photo-file-control">
            <label class="photo-file-label" for="profile-image">Importer une image</label>
            <input class="photo-file-input" id="profile-image" type="file" accept="image/*">
          </div>
          <label class="avatar-select-label">Choisir un avatar
            <select id="profile-avatar" name="avatar">${["Lina","Milo","Aïsha","Noah","Zoe","Kenzo"].map(seed => `<option ${seed === state.profileSeed ? "selected" : ""}>${seed}</option>`).join("")}</select>
          </label>
          <small class="photo-help">Images JPG, PNG ou autre format image (5 Mo maximum).</small>
        </div>
      </div>
      <p class="photo-error" id="photo-error" role="alert"></p>
      <label>Prénom<input name="name" maxlength="30" required value="${escapeHTML(state.profileName)}"></label>
      <label>Bio<textarea name="bio" maxlength="150" rows="3">${escapeHTML(state.profileBio)}</textarea></label>
      <button class="primary-btn" type="submit">Enregistrer les modifications</button>
    </form>`);
  modal.classList.add("settings-fullscreen");
  const form = modal.querySelector("#profile-edit-form");
  const fileInput = form.querySelector("#profile-image");
  const avatarSelect = form.querySelector("#profile-avatar");
  const preview = form.querySelector("#photo-preview");
  const error = form.querySelector("#photo-error");
  let photoSource = state.profilePhotoType;
  let imageData = state.profileImageData;
  const updatePhotoPreview = () => {
    const isImage = photoSource === "image";
    fileInput.disabled = !isImage;
    avatarSelect.disabled = isImage;
    preview.src = isImage && imageData ? imageData : avatar(avatarSelect.value, "d7ef75");
  };
  form.querySelectorAll('input[name="photoSource"]').forEach(input => {
    input.onchange = () => {
      photoSource = input.value;
      error.textContent = "";
      updatePhotoPreview();
    };
  });
  avatarSelect.onchange = () => {
    photoSource = "avatar";
    form.querySelector('input[name="photoSource"][value="avatar"]').checked = true;
    error.textContent = "";
    updatePhotoPreview();
  };
  fileInput.onchange = () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      error.textContent = translateText("Choisissez un fichier image valide.");
      fileInput.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      error.textContent = translateText("L’image doit faire 5 Mo maximum.");
      fileInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        error.textContent = translateText("Impossible de lire cette image. Réessayez.");
        return;
      }
      imageData = reader.result;
      photoSource = "image";
      form.querySelector('input[name="photoSource"][value="image"]').checked = true;
      error.textContent = "";
      updatePhotoPreview();
    };
    reader.onerror = () => {
      error.textContent = translateText("Impossible de lire cette image. Réessayez.");
    };
    reader.readAsDataURL(file);
  };
  updatePhotoPreview();
  form.onsubmit = async event => {
    event.preventDefault();
    if (photoSource === "image" && !imageData) {
      error.textContent = translateText("Importez une image avant d’enregistrer.");
      fileInput.focus();
      return;
    }
    state.profileName = form.elements.name.value.trim();
    state.profileBio = form.elements.bio.value.trim();
    state.profileSeed = form.elements.avatar.value;
    state.profilePhotoType = photoSource;
    state.profileImageData = photoSource === "image" ? imageData : "";
    try {
      await saveProfileToSupabase();
      modal.remove();
      renderDashboardView();
    } catch (saveError) {
      error.textContent = saveError.message || "Impossible d’enregistrer le profil.";
    }
  };
}

function openProfileSettings() {
  const modal = createModal("Paramètres du profil", `
    <div class="profile-settings-avatar">
      <button class="profile-settings-avatar-button" id="open-account-details" type="button">
        <img src="${escapeHTML(profilePhoto())}" alt="${escapeHTML(translateText("Photo de profil"))}">
        <span>Voir les informations du compte</span>
      </button>
    </div>
    <div class="settings-list profile-settings-list">
      <button class="settings-theme-link" id="settings-photo">${icon("profile", 20)}<span><strong>Photo de profil</strong><small>Importer une image ou choisir un avatar</small></span><span>›</span></button>
      <label class="setting-row"><span><strong>Visibilité du profil</strong><small>Choisissez qui peut voir votre profil</small></span>
        <select id="profile-visibility">
          ${getAge(state.birth) < 18 ? '<option value="under_18">Moins de 18 ans</option>' : ""}
          <option value="friends">Amis</option><option value="everyone">Tout le monde</option>
        </select>
      </label>
      <label class="setting-row"><span><strong>Scan automatique</strong><small>Actualiser la recherche lorsque votre position change</small></span>
        <input id="auto-scan" type="checkbox" class="settings-switch"></label>
      ${getAge(state.birth) >= 18 ? `<label class="setting-row"><span><strong>Partager ma zone habituelle</strong><small>À configurer chez vous. Votre position sera arrondie à environ 1 km et votre profil pourra apparaître près de cette zone même déconnecté. Réservé aux adultes. Pour la mettre à jour, désactivez puis réactivez ce réglage depuis chez vous.</small></span>
        <input id="home-area-sharing" type="checkbox" class="settings-switch" disabled></label>
      <p class="home-area-status" id="home-area-status" role="status">Chargement de votre réglage de zone habituelle...</p>` : ""}
      ${isNativeMunuApp ? `<label class="setting-row"><span><strong>Localisation en arrière-plan</strong><small>Partager votre position quand Munu est en arrière-plan. Le suivi s’arrête à la déconnexion.</small></span>
        <input id="background-location" type="checkbox" class="settings-switch"></label>
      <p class="background-location-status" id="background-location-status" role="status">${escapeHTML(state.backgroundLocationStatusMessage)}</p>` : ""}
      <label class="setting-row"><span><strong>Messages</strong><small>Autoriser les demandes de message</small></span>
        <input id="allow-messages" type="checkbox" class="settings-switch"></label>
      <button class="settings-theme-link" id="settings-notifications">${icon("bell", 20)}<span><strong>Notifications</strong><small>Choisir les alertes du navigateur</small></span><span>›</span></button>
      <button class="settings-theme-link" id="settings-language">${icon("globe", 20)}<span><strong>Langue</strong><small>Choisir la langue d’utilisation de l’application</small></span><span>›</span></button>
      <button class="settings-theme-link" id="settings-theme">${icon("settings", 20)}<span><strong>Apparence et thème</strong><small>Choisir le thème de l’application</small></span><span>›</span></button>
      <button class="settings-theme-link" id="settings-discussions">${icon("chat", 20)}<span><strong>Discussions</strong><small>Personnaliser le fond d’écran de chaque discussion</small></span><span>›</span></button>
      <button class="settings-theme-link" id="settings-about">${icon("info", 20)}<span><strong>À propos de Munu</strong><small>Version, mentions légales et confidentialité</small></span><span>›</span></button>
      <button class="settings-theme-link" id="settings-signout"><span><strong>Se déconnecter</strong><small>Fermer cette session Munu</small></span><span>›</span></button>
    </div>`);
  modal.classList.add("settings-fullscreen");
  const visibility = modal.querySelector("#profile-visibility");
  visibility.value = state.profileVisibility;
  visibility.onchange = async () => {
    state.profileVisibility = visibility.value;
    try {
      await saveProfileToSupabase();
    } catch (error) {
      alert(translateText("Impossible d’enregistrer ce réglage : ") + error.message);
    }
  };
  const homeAreaSharing = modal.querySelector("#home-area-sharing");
  if (homeAreaSharing) {
    const homeAreaStatus = modal.querySelector("#home-area-status");
    homeAreaSharing.onchange = async () => {
      const shouldShare = homeAreaSharing.checked;
      const previousState = !shouldShare;
      if (shouldShare && !window.confirm(translateText("Confirmez-vous être actuellement chez vous ? Munu conservera uniquement une position approximative et votre profil pourra apparaître près de cette zone même lorsque vous êtes déconnecté. Vous pourrez désactiver ce partage à tout moment."))) {
        homeAreaSharing.checked = false;
        return;
      }
      homeAreaSharing.disabled = true;
      homeAreaStatus.textContent = translateText(shouldShare
        ? "Enregistrement de votre zone habituelle..."
        : "Suppression de votre zone habituelle...");
      try {
        if (shouldShare) {
          const position = await getCurrentDevicePosition();
          const { error } = await supabaseClient.rpc("set_my_home_area", {
            p_latitude: Math.round(position.coords.latitude * 100) / 100,
            p_longitude: Math.round(position.coords.longitude * 100) / 100
          });
          if (error) throw error;
          homeAreaStatus.textContent = translateText("Zone habituelle enregistrée. Votre profil peut apparaître près de cette zone même déconnecté.");
        } else {
          const { error } = await supabaseClient.rpc("clear_my_home_area");
          if (error) throw error;
          homeAreaStatus.textContent = translateText("Zone habituelle désactivée et supprimée.");
        }
      } catch (error) {
        homeAreaSharing.checked = previousState;
        homeAreaStatus.textContent = translateText(shouldShare
          ? "Impossible d’enregistrer la zone habituelle : "
          : "Impossible de supprimer la zone habituelle : ") + error.message;
      } finally {
        homeAreaSharing.disabled = false;
      }
    };
    void supabaseClient.rpc("get_my_home_area_status").then(({ data, error }) => {
      if (error) throw error;
      if (typeof data !== "boolean") throw new Error("Unexpected home-area status response.");
      homeAreaSharing.checked = data;
      homeAreaStatus.textContent = translateText(data
        ? "Zone habituelle enregistrée. Votre profil peut apparaître près de cette zone même déconnecté."
        : "Partagez uniquement une zone que vous acceptez de rendre visible.");
      homeAreaSharing.disabled = false;
    }).catch(error => {
      homeAreaStatus.textContent = translateText("Impossible de vérifier le réglage de zone habituelle : ") + error.message;
      homeAreaSharing.disabled = false;
    });
  }
  const scan = modal.querySelector("#auto-scan");
  scan.checked = state.autoScan;
  scan.onchange = () => {
    state.autoScan = scan.checked;
    localStorage.setItem("munu-auto-scan", String(state.autoScan));
    if (scan.checked && !state.backgroundLocationEnabled) startNearbyWatch();
    else stopNearbyWatch();
    saveProfileToSupabase().catch(error => {
      alert(translateText("Impossible d’enregistrer ce réglage : ") + error.message);
    });
  };
  const backgroundLocation = modal.querySelector("#background-location");
  if (backgroundLocation) {
    backgroundLocation.checked = state.backgroundLocationEnabled;
    backgroundLocation.onchange = async () => {
      const preferenceKey = backgroundLocationPreferenceKey();
      if (backgroundLocation.checked) {
        state.backgroundLocationEnabled = true;
        stopNearbyWatch();
        const started = await startBackgroundLocationTracking();
        if (!started) {
          backgroundLocation.checked = false;
          state.backgroundLocationEnabled = false;
        }
        return;
      }
      state.backgroundLocationEnabled = false;
      if (preferenceKey) localStorage.removeItem(preferenceKey);
      try {
        await stopBackgroundLocationTracking();
        setBackgroundLocationStatus(translateText("Le suivi en arrière-plan est désactivé."));
        if (state.autoScan && state.location) startNearbyWatch();
      } catch (error) {
        state.backgroundLocationEnabled = true;
        backgroundLocation.checked = true;
        if (preferenceKey) localStorage.setItem(preferenceKey, "true");
        setBackgroundLocationStatus(translateText("Impossible d’arrêter le suivi en arrière-plan : ") + error.message);
        console.error("Could not stop background location from Settings:", error);
      }
    };
  }
  const messages = modal.querySelector("#allow-messages");
  messages.checked = state.allowMessages;
  messages.onchange = async () => {
    state.allowMessages = messages.checked;
    try {
      await saveProfileToSupabase();
    } catch (error) {
      alert(translateText("Impossible d’enregistrer ce réglage : ") + error.message);
    }
  };
  modal.querySelector("#open-account-details").onclick = () => {
    modal.remove();
    openAccountSettings();
  };
  modal.querySelector("#settings-photo").onclick = () => {
    modal.remove();
    openProfileEditor();
  };
  modal.querySelector("#settings-notifications").onclick = () => {
    modal.remove();
    openNotificationSettings();
  };
  modal.querySelector("#settings-language").onclick = () => {
    modal.remove();
    openLanguageSettings(false);
  };
  modal.querySelector("#settings-theme").onclick = () => {
    modal.remove();
    openThemeSettings();
  };
  modal.querySelector("#settings-discussions").onclick = () => {
    modal.remove();
    openDiscussionSettings();
  };
  modal.querySelector("#settings-about").onclick = () => {
    modal.remove();
    openAbout();
  };
  modal.querySelector("#settings-signout").onclick = async () => {
    modal.remove();
    await signOut();
  };
}

function openAccountSettings() {
  const accountContact = state.user.email || state.user.phone || translateText("Non renseigné");
  const modal = createModal("Mon compte", `
    <button class="profile-settings-back" id="account-settings-back" type="button">‹ Retour aux paramètres</button>
    <div class="profile-settings-avatar">
      <button class="profile-settings-avatar-button" id="account-photo-edit" type="button">
        <img src="${escapeHTML(profilePhoto())}" alt="${escapeHTML(translateText("Photo de profil"))}">
        <span>Modifier la photo de profil</span>
      </button>
    </div>
    <div class="account-details-list">
      <div class="account-detail-row"><span>Nom du compte</span><strong>${escapeHTML(state.profileName)}</strong></div>
      <div class="account-detail-row"><span>E-mail ou numéro du compte</span><strong>${escapeHTML(accountContact)}</strong>
        <span>Adresse e-mail ou numéro utilisé pour se connecter.</span></div>
      <section class="account-password-section">
        <h3>Mot de passe</h3>
        <p class="account-password-mask" aria-label="Mot de passe masqué">••••••••</p>
        <p>Le mot de passe actuel ne peut pas être affiché. Vous pouvez toutefois le modifier ici.</p>
        <button class="small-btn" id="account-password-toggle" type="button">Modifier mon mot de passe</button>
        <form class="account-password-form" id="account-password-form" hidden>
          <label>Nouveau mot de passe<input name="new-password" type="password" minlength="8" autocomplete="new-password" required></label>
          <label>Confirmer le nouveau mot de passe<input name="confirm-password" type="password" minlength="8" autocomplete="new-password" required></label>
          <p class="account-password-status" id="account-password-status" role="status"></p>
          <button class="primary-btn" type="submit">Mettre à jour le mot de passe</button>
        </form>
      </section>
    </div>`);
  modal.classList.add("settings-fullscreen");
  modal.querySelector("#account-settings-back").onclick = () => {
    modal.remove();
    openProfileSettings();
  };
  modal.querySelector("#account-photo-edit").onclick = () => {
    modal.remove();
    openProfileEditor();
  };
  const form = modal.querySelector("#account-password-form");
  const status = modal.querySelector("#account-password-status");
  const submit = form.querySelector('button[type="submit"]');
  modal.querySelector("#account-password-toggle").onclick = () => {
    form.hidden = !form.hidden;
    if (!form.hidden) form.querySelector('[name="new-password"]').focus();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const newPassword = form.elements["new-password"].value;
    const confirmation = form.elements["confirm-password"].value;
    if (newPassword.length < 8) {
      status.textContent = translateText("Le mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    if (newPassword !== confirmation) {
      status.textContent = translateText("Les mots de passe ne correspondent pas.");
      return;
    }
    submit.disabled = true;
    submit.textContent = translateText("Enregistrement...");
    status.classList.remove("success");
    status.textContent = "";
    try {
      if (!supabaseClient || !state.user) throw new Error("Vous devez être connecté à Munu.");
      const { error } = await supabaseClient.auth.updateUser({ password: newPassword });
      if (error) throw error;
      form.reset();
      status.classList.add("success");
      status.textContent = translateText("Votre mot de passe a été modifié.");
    } catch (error) {
      status.textContent = translateText("Impossible de modifier le mot de passe : ") + error.message;
    } finally {
      submit.disabled = false;
      submit.textContent = translateText("Mettre à jour le mot de passe");
    }
  };
}

function openNotificationSettings() {
  let preferences;
  try {
    preferences = readNotificationPreferences();
  } catch (error) {
    alert(translateText("Impossible d’enregistrer ce réglage : ") + error.message);
    return;
  }
  const notificationSupported = typeof Notification !== "undefined";
  const permissionGranted = notificationSupported && Notification.permission === "granted";
  const secureContext = window.isSecureContext;
  const permissionMessage = !notificationSupported
    ? "Ce navigateur ne prend pas en charge les notifications système."
    : !secureContext
      ? "Ouvre Munu en HTTPS (ou sur localhost) pour autoriser les notifications."
      : Notification.permission === "granted"
        ? "Notifications autorisées."
        : Notification.permission === "denied"
          ? "Les notifications sont bloquées dans les paramètres de votre navigateur."
          : "Cliquez pour demander l’autorisation au navigateur.";
  const permissionButtonLabel = !notificationSupported
    ? "Navigateur incompatible"
    : !secureContext
      ? "Connexion sécurisée requise"
      : Notification.permission === "granted"
        ? "Notifications déjà autorisées"
        : Notification.permission === "denied"
          ? "Autorisation bloquée dans le navigateur"
          : "Autoriser les notifications";
  const modal = createModal("Paramètres des notifications", `
    <p class="notification-settings-description">Configurez le son des alertes quand Munu est ouvert et les notifications du navigateur en arrière-plan.</p>
    <div class="settings-list notification-settings-list">
      <div class="notification-permission">
        <span id="notification-permission-status" role="status">${permissionMessage}</span>
        <button class="small-btn" id="request-notification-permission" type="button" ${!notificationSupported || !secureContext || Notification.permission !== "default" ? "disabled" : ""}>${permissionButtonLabel}</button>
      </div>
      <label class="setting-row"><span><strong>Notifications du navigateur</strong><small>Afficher les alertes système quand Munu est en arrière-plan.</small></span>
        <input id="notifications-enabled" type="checkbox" class="settings-switch" ${preferences.enabled ? "checked" : ""} ${permissionGranted ? "" : "disabled"}></label>
      <label class="setting-row"><span><strong>Son des notifications</strong><small>Jouer un son bref pour les nouveaux messages et demandes d’amis quand Munu est ouvert.</small></span>
        <input id="notifications-sound" type="checkbox" class="settings-switch" ${preferences.sound ? "checked" : ""}></label>
      <label class="setting-row"><span><strong>Sonnerie</strong><small>Choisissez le son de vos alertes.</small></span>
        <select id="notification-sound-style">${notificationSoundPresets.map(preset => `<option value="${preset.id}" ${preferences.soundStyle === preset.id ? "selected" : ""}>${escapeHTML(translateText(preset.label))}</option>`).join("")}</select></label>
      <div class="notification-sound-test"><button class="small-btn" id="test-notification-sound" type="button">Tester le son</button></div>
      <label class="setting-row"><span><strong>Demandes d’amis</strong><small>Recevoir une alerte pour les nouvelles demandes d’amis.</small></span>
        <input id="notify-friend-requests" type="checkbox" class="settings-switch" ${preferences.friendRequests ? "checked" : ""}></label>
      <label class="setting-row"><span><strong>Messages</strong><small>Recevoir une alerte pour les nouveaux messages.</small></span>
        <input id="notify-messages" type="checkbox" class="settings-switch" ${preferences.messages ? "checked" : ""}></label>
    </div>`);
  modal.classList.add("settings-fullscreen");
  const enabled = modal.querySelector("#notifications-enabled");
  const sound = modal.querySelector("#notifications-sound");
  const soundStyle = modal.querySelector("#notification-sound-style");
  const friendRequests = modal.querySelector("#notify-friend-requests");
  const messages = modal.querySelector("#notify-messages");
  const updatePreferences = () => {
    preferences = {
      enabled: enabled.checked,
      sound: sound.checked,
      soundStyle: soundStyle.value,
      friendRequests: friendRequests.checked,
      messages: messages.checked
    };
    try {
      saveNotificationPreferences(preferences);
      startNotificationListener();
    } catch (error) {
      alert(translateText("Impossible d’enregistrer ce réglage : ") + error.message);
    }
  };
  enabled.onchange = updatePreferences;
  sound.onchange = updatePreferences;
  soundStyle.onchange = updatePreferences;
  friendRequests.onchange = updatePreferences;
  messages.onchange = updatePreferences;
  modal.querySelector("#test-notification-sound").onclick = () => playNotificationSound("messages", true);
  modal.querySelector("#request-notification-permission").onclick = async event => {
    const button = event.currentTarget;
    const status = modal.querySelector("#notification-permission-status");
    button.disabled = true;
    try {
      const permission = await Notification.requestPermission();
      status.textContent = translateText(permission === "granted"
        ? "Notifications autorisées."
        : permission === "denied"
          ? "Les notifications sont bloquées dans les paramètres de votre navigateur."
          : "Cliquez pour demander l’autorisation au navigateur.");
      button.textContent = translateText(permission === "granted"
        ? "Notifications déjà autorisées"
        : permission === "denied"
          ? "Autorisation bloquée dans le navigateur"
          : "Autoriser les notifications");
      button.disabled = permission !== "default";
      if (permission === "granted") {
        enabled.disabled = false;
        enabled.checked = true;
        updatePreferences();
      }
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  };
}

async function signOut() {
  state.backgroundLocationEnabled = false;
  state.backgroundLocationStatusMessage = "";
  const backgroundLocationKey = backgroundLocationPreferenceKey();
  if (backgroundLocationKey) localStorage.removeItem(backgroundLocationKey);
  try {
    await stopBackgroundLocationTracking();
  } catch (error) {
    alert(translateText("Impossible d’arrêter le suivi en arrière-plan : ") + error.message);
  }
  stopNearbyWatch();
  stopNotificationListener();
  stopFriendPhotoFeedListener();
  if (state.activeChatChannel) {
    supabaseClient.removeChannel(state.activeChatChannel);
    state.activeChatChannel = null;
  }
  if (state.user) {
    const { error: locationError } = await supabaseClient.rpc("clear_my_location");
    if (locationError) alert(translateText("Impossible d’effacer votre position : ") + locationError.message);
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      alert(translateText("Impossible de fermer la session : ") + error.message);
      return;
    }
  }
  state.user = null;
  state.activeConversationId = null;
  state.conversationWallpapers = Object.create(null);
  state.location = null;
  state.nearbyProfiles = [];
  state.gender = "";
  state.birth = "";
  state.interests = [];
  state.visibility = "Tous";
  state.profilePhotoType = "avatar";
  state.profileImageData = "";
  state.profileAvatarPath = "";
  state.profileVisibility = "everyone";
  state.friendCount = 0;
  state.profilePosts = [];
  state.profilePostsLoading = false;
  state.profilePostsError = "";
  state.profileReels = [];
  state.profileReelsLoading = false;
  state.profileReelsError = "";
  state.allowMessages = true;
  state.profileName = "Lina";
  state.profileBio = "Curieuse du quartier · toujours partante pour découvrir une bonne adresse 🌿";
  landing();
}

function openLanguageSettings(firstUse) {
  const modal = createModal(firstUse ? "Choisissez votre langue" : "Langue", `
    <p class="language-prompt-description">Choisissez une langue pour Munu.</p>
    <div class="language-options">
      <button class="language-choice ${state.language === "fr" ? "selected" : ""}" data-language="fr">
        <strong>Français</strong><span>Continuer en français</span>
      </button>
      <button class="language-choice ${state.language === "en" ? "selected" : ""}" data-language="en">
        <strong>English</strong><span>Continue in English</span>
      </button>
    </div>
    <p class="language-prompt-note">Vous pourrez la modifier plus tard dans les paramètres.</p>`);
  if (firstUse) {
    modal.classList.add("language-first-use");
    modal.querySelector(".modal-close").remove();
    modal.onclick = () => {};
  } else {
    modal.classList.add("settings-fullscreen");
  }
  modal.querySelectorAll(".language-choice").forEach(button => button.onclick = () => {
    state.language = button.dataset.language;
    state.languagePromptPending = false;
    localStorage.setItem("munu-language", state.language);
    applyLanguageMetadata();
    modal.remove();
    if (firstUse) {
      landing();
    } else {
      dashboard();
      openProfileSettings();
    }
  });
}

function applyLanguageMetadata() {
  document.documentElement.lang = state.language;
  document.title = translateText("Munu - Rencontre proche de chez toi");
}

function openAbout() {
  const modal = createModal("À propos de Munu", `
    <header class="about-brand">
      <div class="brand-mark"><img src="image_89973a80.png" alt=""></div>
      <div><h3>Munu</h3><span>Version 1.0.0</span></div>
    </header>
    <p class="about-tagline">Munu — Rencontrez de vraies personnes autour de vous, partagez et échangez en toute simplicité.</p>
    <p class="about-credit"><strong>Conçu et développé par :</strong><br>ANTONIO Brando Daryl<br>À Pointe-Noire, République du Congo</p>
    <p class="about-contact"><strong>E-mail de contact et support :</strong><br><a href="mailto:contact@munu-app.com">contact@munu-app.com</a></p>
    <details class="legal-section">
      <summary>Mentions légales</summary>
      <div class="legal-copy">
        <p><strong>Éditeur :</strong> Munu, conçu et développé par ANTONIO Brando Daryl, à Pointe-Noire, République du Congo.</p>
        <p><strong>Contact :</strong> <a href="mailto:contact@munu-app.com">contact@munu-app.com</a>.</p>
        <p><strong>Hébergement :</strong> l’hébergeur n’est pas défini dans cette maquette et devra être renseigné avant sa mise en ligne publique.</p>
        <p><strong>Propriété intellectuelle :</strong> les éléments propres à Munu sont protégés. Les contenus tiers restent soumis à leurs licences respectives.</p>
      </div>
    </details>
    <details class="legal-section">
      <summary>Conditions d’utilisation</summary>
      <div class="legal-copy">
        <p><strong>Âge minimum :</strong> l’inscription est réservée aux personnes âgées d’au moins 15 ans. En créant un compte, l’utilisateur confirme que sa date de naissance est exacte.</p>
        <p>Les membres de moins de 18 ans peuvent choisir une visibilité limitée aux autres mineurs ou ouverte à tous. Chacun doit respecter ce choix et ne pas chercher à contourner les protections d’âge.</p>
        <ul>
          <li>Respecter les autres : harcèlement, menaces, discrimination, usurpation d’identité et contenus illégaux sont interdits.</li>
          <li>Ne publier que des photos, vidéos et informations que l’on est autorisé à partager; respecter la vie privée et le consentement des personnes représentées.</li>
          <li>Ne pas publier son adresse exacte, ses coordonnées sensibles ou celles d’une autre personne.</li>
          <li>Utiliser les outils de signalement et contacter le support en cas de problème.</li>
        </ul>
        <p>Munu peut retirer un contenu ou suspendre un accès en cas d’abus, sous réserve des règles applicables. Ces conditions devront être adaptées au service final et à son droit applicable.</p>
      </div>
    </details>
    <details class="legal-section">
      <summary>Politique de confidentialité</summary>
      <div class="legal-copy">
        <p><strong>Données concernées :</strong> selon les fonctions activées, Munu peut traiter le prénom, le genre, la date de naissance, les centres d’intérêt, les coordonnées de compte, la photo ou l’avatar, les publications, les messages, les préférences et la position nécessaire à la recherche de proximité.</p>
        <p><strong>Utilisation :</strong> ces données servent à créer et afficher le profil, proposer des personnes dans un rayon pouvant aller jusqu’à 2 km, permettre les échanges, gérer les préférences et protéger la communauté. La géolocalisation doit être demandée avec autorisation; la position exacte ne doit pas être affichée publiquement.</p>
        <p><strong>Mineurs :</strong> l’âge minimum est de 15 ans. Les paramètres de visibilité des 15–17 ans doivent être respectés. Munu ne doit pas utiliser leurs données à des fins de publicité ciblée.</p>
        <p><strong>Durée et droits :</strong> dans le service final, les données ne devraient être conservées que le temps nécessaire, puis supprimées selon les obligations applicables. Pour demander l’accès, la rectification ou la suppression de données, ou retirer un consentement, écrivez à <a href="mailto:contact@munu-app.com">contact@munu-app.com</a>.</p>
        <p><strong>Données et stockage :</strong> les comptes, profils, relations d’amitié et messages sont enregistrés dans le projet Supabase associé à Munu. Les photos publiées et vidéos sont conservées dans un stockage privé et supprimées automatiquement 24 heures après leur téléversement; les publications et les liens vers les médias sont également supprimés. Les photos de profil ne sont pas concernées par cette suppression automatique. Les notes vocales des discussions sont stockées dans un espace privé et accessibles uniquement aux membres de la conversation. Si vous autorisez la géolocalisation, vos coordonnées de scan en temps réel sont traitées pour la découverte à proximité; elles ne sont jamais affichées aux autres membres, sont supprimées à la déconnexion et celles de plus de 10 minutes sont nettoyées automatiquement. Si vous activez le partage facultatif de votre zone habituelle (réservé aux adultes), une position approximative est conservée après la déconnexion jusqu’à la désactivation du partage. Elle est présentée comme une zone habituelle, jamais comme une présence actuelle. Pour une zone habituelle, les autres membres ne reçoivent qu’une distance approximative. La région d’hébergement dépend de la configuration du projet Supabase. Les images et polices chargées depuis d’autres services peuvent transmettre des données techniques à ces services.</p>
        <p>Dans l’application mobile, si vous activez explicitement la localisation en arrière-plan dans les réglages, Munu peut mettre à jour votre position lorsque l’application est en arrière-plan. Le suivi s’arrête à la déconnexion et dépend des autorisations, de la batterie, du GPS et du réseau; le système peut le suspendre.</p>
        <p><strong>Actualités :</strong> les titres, extraits et images sont mis en cache dans Supabase pendant 24 heures puis supprimés automatiquement. Les centres d’intérêt et la langue choisie sont transmis aux sources d’actualité via Supabase (GNews, ou le flux RSS de RFI pour la musique en français); aucun identifiant de compte, message ou position n’est inclus. Les articles s’ouvrent sur leur source originale.</p>
      </div>
    </details>
    <p class="legal-draft-notice">Ces informations sont un projet indicatif, pas un avis juridique. Avant le lancement, il faudra les faire vérifier et compléter notamment avec l’entité éditrice officielle, l’hébergeur, les durées de conservation et les traitements réellement mis en place.</p>
    <p class="about-copyright">© 2026 Munu app. Tous droits réservés.</p>
  `);
  modal.classList.add("settings-fullscreen");
}

function getConversationWallpaper(conversationId) {
  const key = String(conversationId);
  const saved = state.conversationWallpapers[key]
    || (state.user && localStorage.getItem(`munu-chat-theme-${state.user.id}-${key}`));
  return wallpaperOptions.some(option => option.id === saved) ? saved : "classic";
}

function saveConversationWallpaper(conversationId, wallpaperId) {
  const key = String(conversationId);
  state.conversationWallpapers[key] = wallpaperId;
  if (state.user) {
    localStorage.setItem(`munu-chat-theme-${state.user.id}-${key}`, wallpaperId);
  }
}

function updateMessagesUnreadBadge(conversations) {
  const unreadTotal = conversations.reduce((total, conversation) => {
    const count = Number(conversation.unread_count) || 0;
    return total + Math.max(0, count);
  }, 0);
  const button = document.querySelector("#messages");
  const badge = document.querySelector("#messages-unread-badge");
  if (!button || !badge) return;

  badge.hidden = unreadTotal === 0;
  badge.textContent = String(unreadTotal);
  button.setAttribute("aria-label", unreadTotal
    ? `${translateText("Messagerie")}, ${translateText("Messages non lus : ")}${unreadTotal}`
    : translateText("Messagerie"));
}

async function refreshMessagesUnreadBadge() {
  if (!supabaseClient || !state.user) return;
  try {
    const { data, error } = await supabaseClient.rpc("list_my_conversations");
    if (error) {
      console.error("Could not refresh unread message counts:", error);
      return;
    }
    const conversations = Array.isArray(data) ? data : [];
    updateMessagesUnreadBadge(conversations);
    const list = document.querySelector("#conversation-list");
    if (list) await renderConversationList(list, conversations);
  } catch (error) {
    console.error("Could not refresh unread message counts:", error);
  }
}

async function markConversationRead(conversationId) {
  try {
    const { error } = await supabaseClient.rpc("mark_conversation_read", {
      p_conversation_id: conversationId
    });
    if (error) {
      console.error("Could not mark conversation as read:", error);
      return error;
    }
    return null;
  } catch (error) {
    console.error("Could not mark conversation as read:", error);
    return error;
  }
}

const conversationMediaExtensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov"
};
const maxConversationMediaBytes = 25 * 1024 * 1024;

async function sendConversationMedia(conversationId, file, composeStatus, thread, controls) {
  const mimeType = String(file.type || "").split(";")[0].toLowerCase();
  const kind = mimeType.startsWith("image/") ? "image" : mimeType.startsWith("video/") ? "video" : "";
  const extension = conversationMediaExtensions[mimeType];
  if (!kind || !extension) {
    composeStatus.textContent = translateText("Ce type de fichier n’est pas pris en charge.");
    return false;
  }
  if (!file.size) {
    composeStatus.textContent = translateText("Le fichier est vide.");
    return false;
  }
  if (file.size > maxConversationMediaBytes) {
    composeStatus.textContent = translateText("Le fichier dépasse la limite de 25 Mo.");
    return false;
  }

  controls.forEach(control => { control.disabled = true; });
  composeStatus.textContent = translateText("Téléversement du média...");
  const path = `${conversationId}/${state.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
  const storage = supabaseClient.storage.from("munu-chat-media");
  try {
    const { error: uploadError } = await storage.upload(path, file, {
      contentType: mimeType,
      cacheControl: "3600",
      upsert: false
    });
    if (uploadError) throw uploadError;

    const { error: messageError } = await supabaseClient.from("messages").insert({
      conversation_id: conversationId,
      sender_id: state.user.id,
      body: `media-message:${kind}:${path}`
    });
    if (messageError) {
      const { error: cleanupError } = await storage.remove([path]);
      if (cleanupError) console.error("Could not remove an unreferenced chat media file:", cleanupError);
      throw messageError;
    }

    composeStatus.textContent = "";
    await loadConversationMessages(conversationId, thread);
    await refreshMessagesUnreadBadge();
    return true;
  } catch (error) {
    console.error("Could not send conversation media:", error);
    composeStatus.textContent = translateText("Impossible d’envoyer le média : ") + error.message;
    return false;
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
}

function getConversationPreview(body) {
  if (!body) return translateText("Démarrer la conversation");
  if (body === "media-deleted") return translateText("Un média a été supprimé");
  if (body.startsWith("voice-note:")) return translateText("Note vocale");
  if (body.startsWith("media-message:image:")) return translateText("Photo partagée");
  if (body.startsWith("media-message:video:")) return translateText("Vidéo partagée");
  return body;
}

async function renderConversationList(container, conversations) {
  if (!container.isConnected) return;
  if (!conversations.length) {
    container.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Ajoutez un ami et acceptez sa demande pour commencer à discuter."))}</p>`;
    return;
  }

  let people;
  try {
    people = await Promise.all(conversations.map(async conversation => ({
      ...conversation,
      avatarUrl: await resolveAvatarUrl(conversation.avatar_url) || avatar(conversation.display_name)
    })));
  } catch (error) {
    if (container.isConnected) {
      container.innerHTML = `<p class="scan-error">${escapeHTML(error.message)}</p>`;
    }
    return;
  }
  if (!container.isConnected) return;

  container.innerHTML = people.map(conversation => {
    const unreadCount = Math.max(0, Number(conversation.unread_count) || 0);
    const searchText = `${conversation.display_name} ${getConversationPreview(conversation.last_message)}`;
    return `<button class="chat-row" data-conversation="${escapeHTML(conversation.conversation_id)}" data-search-text="${escapeHTML(searchText)}">
      <img src="${escapeHTML(conversation.avatarUrl)}" alt="">
      <span class="chat-row-copy">
        <strong>${escapeHTML(conversation.display_name)}</strong>
        <span class="chat-row-preview">${escapeHTML(getConversationPreview(conversation.last_message))}</span>
      </span>
      ${unreadCount ? `<span class="chat-unread-count" aria-label="${escapeHTML(translateText("Messages non lus : "))}${unreadCount}">${unreadCount}</span>` : ""}
      <span class="chat-row-chevron" aria-hidden="true">›</span>
    </button>`;
  }).join("") + `<p class="conversation-search-empty scan-empty-copy" hidden>${escapeHTML(translateText("Aucune conversation ne correspond à votre recherche."))}</p>`;
  filterConversationRows(container);

  container.querySelectorAll("[data-conversation]").forEach(button => {
    button.onclick = () => {
      const person = people.find(item => String(item.conversation_id) === button.dataset.conversation);
      if (!person) return;
      const listModal = container.closest(".modal-backdrop");
      if (listModal) listModal.remove();
      void openConversation({
        id: person.other_user_id,
        name: person.display_name,
        avatarUrl: person.avatarUrl,
        seed: person.display_name
      }, person.conversation_id);
    };
  });
}

function filterConversationRows(container, messageMatches = new Set(), isSearchPending = false) {
  const searchInput = container.closest(".messages-modal")?.querySelector("#messages-search");
  const normalize = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
  const query = searchInput ? normalize(searchInput.value.trim()) : "";
  const allTerms = query ? query.split(/\s+/).filter(Boolean) : [];
  const searchableTerms = allTerms.some(term => term.length >= 2)
    ? allTerms.filter(term => term.length >= 2).slice(0, MESSAGE_SEARCH_MAX_TERMS)
    : allTerms;
  const rows = [...container.querySelectorAll(".chat-row")];
  let visibleRows = 0;
  rows.forEach(row => {
    const text = normalize(row.dataset.searchText || "");
    const matches = !query || searchableTerms.every(term => text.includes(term)) || messageMatches.has(row.dataset.conversation);
    row.hidden = !matches;
    if (matches) visibleRows += 1;
  });
  const emptyState = container.querySelector(".conversation-search-empty");
  if (emptyState) emptyState.hidden = !query || visibleRows > 0 || isSearchPending;
}

function getConversationMessageSearchTerms(query) {
  return query.trim().split(/\s+/).filter(term => term.length >= 2).slice(0, MESSAGE_SEARCH_MAX_TERMS);
}

async function searchConversationMessages(terms, conversations) {
  const allowedConversationIds = new Set(conversations.map(conversation => String(conversation.conversation_id)));
  if (!terms.length || !allowedConversationIds.size) return new Set();

  const pageSize = 500;
  let matches = null;
  for (const term of terms) {
    const escapedTerm = term.replace(/[\\%_]/g, character => `\\${character}`);
    const termMatches = new Set();
    let offset = 0;
    while (true) {
      const { data, error } = await supabaseClient.from("messages")
        .select("id, conversation_id, body")
        .ilike("body", `%${escapedTerm}%`)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;

      const page = Array.isArray(data) ? data : [];
      const messageIds = page.map(message => message.id);
      let hiddenMessageIds = new Set();
      if (messageIds.length) {
        const { data: hiddenMessages, error: hiddenError } = await supabaseClient.from("message_deletions")
          .select("message_id")
          .eq("user_id", state.user.id)
          .in("message_id", messageIds);
        if (hiddenError) throw hiddenError;
        hiddenMessageIds = new Set((hiddenMessages || []).map(message => message.message_id));
      }

      page.forEach(message => {
        const body = String(message.body || "");
        const isTextMessage = body !== "media-deleted" &&
          !body.startsWith("media-message:") &&
          !body.startsWith("voice-note:");
        const conversationId = String(message.conversation_id);
        if (isTextMessage && !hiddenMessageIds.has(message.id) && allowedConversationIds.has(conversationId)) {
          termMatches.add(conversationId);
        }
      });

      if (termMatches.size === allowedConversationIds.size || page.length < pageSize) break;
      offset += page.length;
    }

    matches = matches === null
      ? termMatches
      : new Set([...matches].filter(conversationId => termMatches.has(conversationId)));
    if (!matches.size) break;
  }
  return matches || new Set();
}

function openConversationThemePicker(conversationId, thread) {
  const selectedWallpaper = getConversationWallpaper(conversationId);
  const modal = createModal("Thème de la discussion", `
    <p class="theme-description">Choisir un thème pour cette discussion.</p>
    <div class="wallpaper-theme-options">
      ${wallpaperOptions.map(option => `
        <button class="wallpaper-theme-option ${selectedWallpaper === option.id ? "selected" : ""}"
          data-wallpaper="${option.id}" aria-pressed="${selectedWallpaper === option.id}">
          <span class="wallpaper-theme-preview wallpaper-${option.id}"></span>
          <strong>${escapeHTML(option.name)}</strong>
        </button>
      `).join("")}
    </div>`);
  modal.classList.add("wallpaper-picker-backdrop");
  modal.querySelector(".modal").classList.add("wallpaper-picker-modal");
  modal.querySelector(".modal-grip").remove();
  modal.querySelectorAll("[data-wallpaper]").forEach(button => {
    button.onclick = () => {
      const selected = button.dataset.wallpaper;
      saveConversationWallpaper(conversationId, selected);
      thread.className = `message-thread wallpaper-${selected}`;
      modal.remove();
    };
  });
}

async function openDiscussionSettings() {
  const modal = createModal("Discussions", `
    <p class="theme-description">Choisissez un fond d’écran différent pour chaque conversation.</p>
    <div class="discussion-settings-list" id="discussion-settings-list"><p class="scan-empty-copy">Chargement des discussions...</p></div>`);
  modal.classList.add("settings-fullscreen");
  const container = modal.querySelector("#discussion-settings-list");
  const { data, error } = await supabaseClient.rpc("list_my_conversations");
  if (error) {
    container.innerHTML = `<p class="scan-error">${escapeHTML(error.message)}</p>`;
    return;
  }
  if (!data.length) {
    container.innerHTML = '<p class="scan-empty-copy">Vos discussions avec vos amis apparaîtront ici.</p>';
    return;
  }
  let conversations;
  try {
    conversations = await Promise.all(data.map(async conversation => ({
      ...conversation,
      avatarUrl: await resolveAvatarUrl(conversation.avatar_url) || avatar(conversation.display_name)
    })));
  } catch (error) {
    container.innerHTML = `<p class="scan-error">${escapeHTML(error.message)}</p>`;
    return;
  }
  container.innerHTML = conversations.map((person, index) => {
    const wallpaperId = getConversationWallpaper(person.conversation_id);
    const wallpaper = wallpaperOptions.find(option => option.id === wallpaperId) || wallpaperOptions[0];
    return `<div class="discussion-setting-row">
      <img src="${escapeHTML(person.avatarUrl)}" alt="">
      <span><strong>${escapeHTML(person.display_name)}</strong><small>${escapeHTML(translateText(`Fond : ${wallpaper.name}`))}</small></span>
      <button class="small-btn" data-discussion="${index}">Modifier</button>
    </div>`;
  }).join("");
  container.querySelectorAll("[data-discussion]").forEach(button => button.onclick = () => {
    const person = conversations[Number(button.dataset.discussion)];
    modal.remove();
    void openConversation({
      id: person.other_user_id,
      name: person.display_name,
      avatarUrl: person.avatarUrl,
      seed: person.display_name
    }, person.conversation_id);
  });
}

async function openConversation(person, conversationId = null) {
  if (!conversationId) {
    const { data, error } = await supabaseClient.rpc("get_or_create_conversation", {
      p_target_id: person.id
    });
    if (error) {
      alert(translateText("Impossible d’ouvrir cette discussion : ") + error.message);
      return;
    }
    conversationId = data;
  }
  if (state.activeChatChannel) {
    supabaseClient.removeChannel(state.activeChatChannel);
    state.activeChatChannel = null;
  }

  const wallpaperId = getConversationWallpaper(conversationId);
  const modal = createModal(person.name, `
    <div class="conversation-contact">
      <img src="${escapeHTML(personAvatar(person))}" alt="">
      <span><strong>${escapeHTML(person.name)}</strong><small>Messages privés</small></span>
    </div>
    <div class="chat-more-wrap">
      <button class="chat-more-button" type="button" aria-label="Plus d’options" aria-haspopup="menu" aria-expanded="false">${icon("more", 21)}</button>
      <div class="chat-more-menu" role="menu" aria-label="Plus d’options" hidden>
        <button type="button" role="menuitem" data-chat-action="profile">Afficher le profil</button>
        <button type="button" role="menuitem" data-chat-action="theme">Thème de la discussion</button>
      </div>
    </div>
    <div class="message-thread wallpaper-${wallpaperId}" id="message-thread"><p class="scan-empty-copy">Chargement des messages...</p></div>
    <p class="chat-compose-status" id="chat-compose-status" role="status" aria-live="polite"></p>
    <form class="chat-compose" id="chat-compose">
      <input id="chat-media-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime" hidden>
      <button class="chat-tool-btn" id="chat-attach-media" type="button" aria-label="Joindre un média" title="Joindre un média">${icon("paperclip", 20)}</button>
      <button class="chat-tool-btn" id="chat-open-camera" type="button" aria-label="Ouvrir la caméra" title="Ouvrir la caméra">${icon("camera", 20)}</button>
      <button class="chat-record-btn" id="chat-record-voice" type="button" aria-label="Enregistrer une note vocale" title="Enregistrer une note vocale">${icon("mic", 20)}</button>
      <input id="chat-message" maxlength="4000" placeholder="Écrire un message..." required>
      <button class="chat-send-btn" type="submit" aria-label="Envoyer le message" title="Envoyer le message">${icon("plane", 20)}</button>
    </form>`);
  modal.classList.add("chat-fullscreen");
  modal.querySelector(".modal").classList.add("chat-modal");
  modal.querySelector(".modal-grip").remove();
  const header = modal.querySelector(".modal-heading");
  header.classList.add("chat-header");
  header.querySelector("h2").remove();
  const contact = modal.querySelector(".conversation-contact");
  const menuWrap = modal.querySelector(".chat-more-wrap");
  header.insertBefore(contact, header.querySelector(".modal-close"));
  header.insertBefore(menuWrap, header.querySelector(".modal-close"));
  document.body.classList.add("chat-open");

  const thread = modal.querySelector(".message-thread");
  const composeStatus = modal.querySelector("#chat-compose-status");
  const moreButton = modal.querySelector(".chat-more-button");
  const moreMenu = modal.querySelector(".chat-more-menu");
  const voiceButton = modal.querySelector("#chat-record-voice");
  const mediaInput = modal.querySelector("#chat-media-file");
  const attachMediaButton = modal.querySelector("#chat-attach-media");
  const cameraButton = modal.querySelector("#chat-open-camera");
  const composeInput = modal.querySelector("#chat-message");
  const sendButton = modal.querySelector(".chat-send-btn");
  const mediaControls = [attachMediaButton, cameraButton, voiceButton, composeInput, sendButton, mediaInput];
  let voiceRecorder = null;
  let voiceStream = null;
  let voiceChunks = [];
  let recordingClock = null;
  let recordingStartedAt = 0;
  let discardRecording = false;
  let closeCameraModal = null;
  state.activeConversationId = conversationId;

  const releaseVoiceStream = () => {
    if (!voiceStream) return;
    voiceStream.getTracks().forEach(track => track.stop());
    voiceStream = null;
  };
  const resetVoiceButton = () => {
    voiceButton.innerHTML = icon("mic", 20);
    voiceButton.classList.remove("recording");
    voiceButton.setAttribute("aria-label", translateText("Enregistrer une note vocale"));
    voiceButton.title = translateText("Enregistrer une note vocale");
    voiceButton.disabled = false;
  };
  const updateRecordingStatus = () => {
    const elapsed = Math.floor((Date.now() - recordingStartedAt) / 1000);
    const duration = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;
    composeStatus.textContent = `${translateText("Enregistrement…")} ${duration}`;
  };
  const sendVoiceNote = async (blob, mimeType) => {
    composeStatus.textContent = translateText("Téléversement de la note vocale...");
    try {
      const extension = mimeType === "audio/mp4" ? "m4a"
        : mimeType === "audio/ogg" ? "ogg"
          : mimeType === "audio/mpeg" ? "mp3"
            : mimeType === "audio/wav" ? "wav" : "webm";
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
      const path = `${conversationId}/${state.user.id}/${fileName}`;
      const storage = supabaseClient.storage.from("munu-voice-notes");
      const { error: uploadError } = await storage.upload(path, blob, {
        contentType: mimeType,
        cacheControl: "3600",
        upsert: false
      });
      if (uploadError) throw uploadError;

      const { error: messageError } = await supabaseClient.from("messages").insert({
        conversation_id: conversationId,
        sender_id: state.user.id,
        body: `voice-note:${path}`
      });
      if (messageError) {
        const { error: cleanupError } = await storage.remove([path]);
        if (cleanupError) {
          console.error("Could not remove an unreferenced voice note:", cleanupError);
        }
        throw messageError;
      }

      composeStatus.textContent = "";
      await loadConversationMessages(conversationId, thread);
      await refreshMessagesUnreadBadge();
    } catch (error) {
      console.error("Could not send voice note:", error);
      composeStatus.textContent = translateText("Impossible d’envoyer la note vocale : ") + error.message;
    }
  };
  const openConversationCamera = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      composeStatus.textContent = translateText("Votre navigateur ne prend pas en charge l’accès à la caméra.");
      return;
    }

    cameraButton.disabled = true;
    const cameraModal = createModal("Caméra", `
      <div class="chat-camera">
        <div class="chat-camera-preview"><video id="chat-camera-preview" autoplay muted playsinline></video></div>
        <div class="chat-camera-modes" role="group" aria-label="Mode de capture">
          <button type="button" class="selected" data-camera-mode="photo" aria-pressed="true">${translateText("Photo")}</button>
          <button type="button" data-camera-mode="video" aria-pressed="false">${translateText("Vidéo")}</button>
        </div>
        <p class="chat-camera-hint">${translateText("Les vidéos durent au maximum 60 secondes et ne peuvent pas dépasser 25 Mo.")}</p>
        <button class="primary-btn chat-camera-capture" id="chat-camera-capture" type="button" disabled>${translateText("Prendre une photo")}</button>
        <p class="chat-camera-status" id="chat-camera-status" role="status" aria-live="polite"></p>
      </div>`);
    cameraModal.classList.add("chat-camera-backdrop");
    cameraModal.querySelector(".modal").classList.add("chat-camera-modal");
    cameraModal.querySelector(".modal-grip").remove();

    const preview = cameraModal.querySelector("#chat-camera-preview");
    const captureButton = cameraModal.querySelector("#chat-camera-capture");
    const status = cameraModal.querySelector("#chat-camera-status");
    let cameraStream = null;
    let selectedMode = "photo";
    let cameraRecorder = null;
    let cameraChunks = [];
    let cameraRecordingTimer = null;
    let discardCameraRecording = false;

    const stopCameraStream = () => {
      if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
      cameraStream = null;
      preview.srcObject = null;
    };
    const closeCamera = () => {
      if (cameraRecorder && cameraRecorder.state === "recording") {
        discardCameraRecording = true;
        cameraRecorder.stop();
      }
      if (cameraRecordingTimer) clearTimeout(cameraRecordingTimer);
      cameraRecordingTimer = null;
      stopCameraStream();
      cameraModal.remove();
      cameraButton.disabled = false;
      closeCameraModal = null;
    };
    closeCameraModal = closeCamera;
    cameraModal.onclick = event => {
      if (event.target === cameraModal) closeCamera();
    };
    cameraModal.querySelector(".modal-close").onclick = closeCamera;

    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false
      });
      if (!cameraModal.isConnected) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraButton.disabled = false;
        return;
      }
      preview.srcObject = cameraStream;
      await preview.play();
      captureButton.disabled = false;
    } catch (error) {
      status.textContent = translateText("Impossible d’accéder à la caméra : ") + error.message;
      return;
    }

    const setCameraMode = async mode => {
      if (mode === selectedMode || !cameraStream) return;
      if (mode === "video" && !cameraStream.getAudioTracks().length) {
        stopCameraStream();
        try {
          cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: true
          });
          preview.srcObject = cameraStream;
          await preview.play();
        } catch (error) {
          try {
            cameraStream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: "environment" } },
              audio: false
            });
            preview.srcObject = cameraStream;
            await preview.play();
          } catch (restoreError) {
            status.textContent = translateText("Impossible d’accéder à la caméra : ") + restoreError.message;
            captureButton.disabled = true;
            return;
          }
          status.textContent = translateText("L’accès au microphone est nécessaire pour enregistrer une vidéo.");
          return;
        }
      }
      selectedMode = mode;
      status.textContent = "";
      cameraModal.querySelectorAll("[data-camera-mode]").forEach(button => {
        const selected = button.dataset.cameraMode === mode;
        button.classList.toggle("selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
      captureButton.textContent = translateText(mode === "photo" ? "Prendre une photo" : "Enregistrer la vidéo");
    };

    cameraModal.querySelectorAll("[data-camera-mode]").forEach(button => {
      button.onclick = () => { void setCameraMode(button.dataset.cameraMode); };
    });
    captureButton.onclick = () => {
      if (selectedMode === "photo") {
        const canvas = document.createElement("canvas");
        canvas.width = preview.videoWidth;
        canvas.height = preview.videoHeight;
        if (!canvas.width || !canvas.height) {
          status.textContent = translateText("Impossible d’accéder à la caméra : ") + translateText("La caméra n’est pas prête.");
          return;
        }
        const context = canvas.getContext("2d");
        if (!context) {
          status.textContent = translateText("Impossible d’envoyer le média : ") + translateText("La photo n’a pas pu être créée.");
          return;
        }
        context.drawImage(preview, 0, 0, canvas.width, canvas.height);
        status.textContent = translateText("Préparation du média...");
        canvas.toBlob(blob => {
          if (!blob) {
            status.textContent = translateText("Impossible d’envoyer le média : ") + translateText("La photo n’a pas pu être créée.");
            return;
          }
          closeCamera();
          void sendConversationMedia(conversationId, blob, composeStatus, thread, mediaControls);
        }, "image/jpeg", 0.9);
        return;
      }

      if (cameraRecorder && cameraRecorder.state === "recording") {
        captureButton.disabled = true;
        status.textContent = translateText("Préparation du média...");
        cameraRecorder.stop();
        return;
      }
      if (typeof MediaRecorder === "undefined" || !cameraStream.getAudioTracks().length) {
        status.textContent = translateText("Le navigateur ne permet pas l’enregistrement vidéo.");
        return;
      }
      const mimeType = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]
        .find(type => typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(type));
      try {
        cameraRecorder = mimeType
          ? new MediaRecorder(cameraStream, { mimeType, videoBitsPerSecond: 1500000, audioBitsPerSecond: 96000 })
          : new MediaRecorder(cameraStream, { videoBitsPerSecond: 1500000, audioBitsPerSecond: 96000 });
      } catch (error) {
        status.textContent = `${translateText("Le navigateur ne permet pas l’enregistrement vidéo.")} ${error.message}`;
        return;
      }
      cameraChunks = [];
      discardCameraRecording = false;
      cameraModal.querySelectorAll("[data-camera-mode]").forEach(button => { button.disabled = true; });
      cameraRecorder.ondataavailable = event => {
        if (!event.data || !event.data.size) return;
        cameraChunks.push(event.data);
        const capturedSize = cameraChunks.reduce((total, chunk) => total + chunk.size, 0);
        if (capturedSize > maxConversationMediaBytes && cameraRecorder.state === "recording") {
          status.textContent = translateText("Le fichier dépasse la limite de 25 Mo.");
          cameraRecorder.stop();
        }
      };
      cameraRecorder.onstop = () => {
        if (cameraRecordingTimer) clearTimeout(cameraRecordingTimer);
        cameraRecordingTimer = null;
        const blob = new Blob(cameraChunks, { type: (cameraRecorder.mimeType || "video/webm").split(";")[0] });
        cameraChunks = [];
        cameraRecorder = null;
        if (discardCameraRecording) {
          discardCameraRecording = false;
          return;
        }
        if (!blob.size || blob.size > maxConversationMediaBytes) {
          status.textContent = translateText(blob.size
            ? "Le fichier dépasse la limite de 25 Mo."
            : "Le navigateur ne permet pas l’enregistrement vidéo.");
          captureButton.disabled = false;
          captureButton.textContent = translateText("Enregistrer la vidéo");
          cameraModal.querySelectorAll("[data-camera-mode]").forEach(button => { button.disabled = false; });
          return;
        }
        closeCamera();
        void sendConversationMedia(conversationId, blob, composeStatus, thread, mediaControls);
      };
      cameraRecorder.start(1000);
      captureButton.textContent = translateText("Arrêter et envoyer");
      status.textContent = translateText("Enregistrement vidéo...");
      cameraRecordingTimer = setTimeout(() => {
        if (cameraRecorder && cameraRecorder.state === "recording") cameraRecorder.stop();
      }, 60000);
    };
  };
  const startVoiceRecording = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      composeStatus.textContent = translateText("Votre navigateur ne prend pas en charge l’enregistrement audio.");
      return;
    }
    voiceButton.disabled = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!modal.isConnected) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      voiceStream = stream;
      voiceChunks = [];
      const mimeType = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg"]
        .find(type => typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(type));
      voiceRecorder = mimeType
        ? new MediaRecorder(voiceStream, { mimeType })
        : new MediaRecorder(voiceStream);
      voiceRecorder.ondataavailable = event => {
        if (event.data && event.data.size) voiceChunks.push(event.data);
      };
      voiceRecorder.onstop = async () => {
        const stoppedRecorder = voiceRecorder;
        const audioType = (stoppedRecorder.mimeType || "audio/webm").split(";")[0];
        const blob = new Blob(voiceChunks, { type: audioType });
        const shouldDiscard = discardRecording;
        discardRecording = false;
        voiceRecorder = null;
        voiceChunks = [];
        if (recordingClock) clearInterval(recordingClock);
        recordingClock = null;
        releaseVoiceStream();
        resetVoiceButton();
        if (shouldDiscard) {
          composeStatus.textContent = "";
          return;
        }
        if (!blob.size) {
          composeStatus.textContent = translateText("L’enregistrement audio est vide.");
          return;
        }
        await sendVoiceNote(blob, audioType);
      };
      voiceRecorder.start();
      recordingStartedAt = Date.now();
      updateRecordingStatus();
      recordingClock = setInterval(updateRecordingStatus, 1000);
      voiceButton.innerHTML = icon("stop", 18);
      voiceButton.classList.add("recording");
      voiceButton.setAttribute("aria-label", translateText("Arrêter et envoyer la note vocale"));
      voiceButton.title = translateText("Arrêter et envoyer la note vocale");
      voiceButton.disabled = false;
    } catch (error) {
      releaseVoiceStream();
      resetVoiceButton();
      composeStatus.textContent = translateText("Impossible d’accéder au microphone : ") + error.message;
    }
  };

  const closeChat = () => {
    if (voiceRecorder && voiceRecorder.state === "recording") {
      discardRecording = true;
      voiceRecorder.stop();
    } else {
      releaseVoiceStream();
    }
    if (closeCameraModal) closeCameraModal();
    if (recordingClock) clearInterval(recordingClock);
    recordingClock = null;
    document.body.classList.remove("chat-open");
    if (String(state.activeConversationId) === String(conversationId)) {
      state.activeConversationId = null;
    }
    if (state.activeChatChannel) {
      supabaseClient.removeChannel(state.activeChatChannel);
      state.activeChatChannel = null;
    }
    void refreshMessagesUnreadBadge();
  };

  moreButton.onclick = () => {
    const isOpening = moreMenu.hidden;
    moreMenu.hidden = !isOpening;
    moreButton.setAttribute("aria-expanded", String(isOpening));
  };
  modal.addEventListener("click", event => {
    if (event.target === modal) closeChat();
    if (!event.target.closest(".chat-more-wrap")) {
      moreMenu.hidden = true;
      moreButton.setAttribute("aria-expanded", "false");
    }
  });
  modal.querySelector('[data-chat-action="profile"]').onclick = () => {
    const nearbyProfile = state.nearbyProfiles.find(profile => String(profile.id) === String(person.id));
    const profile = {
      ...(nearbyProfile || {}),
      id: person.id,
      name: person.name,
      avatarUrl: person.avatarUrl || (nearbyProfile && nearbyProfile.avatarUrl) || personAvatar(person),
      seed: person.name,
      friendshipStatus: "friends",
      interests: nearbyProfile ? nearbyProfile.interests : []
    };
    state.profileReturnConversation = {
      person: {
        id: person.id,
        name: person.name,
        avatarUrl: personAvatar(person),
        seed: person.name
      },
      conversationId
    };
    closeChat();
    modal.remove();
    openFriendProfile(profile);
  };
  modal.querySelector('[data-chat-action="theme"]').onclick = () => {
    moreMenu.hidden = true;
    moreButton.setAttribute("aria-expanded", "false");
    openConversationThemePicker(conversationId, thread);
  };
  modal.querySelector(".modal-close").addEventListener("click", closeChat);
  voiceButton.onclick = () => {
    if (voiceRecorder && voiceRecorder.state === "recording") {
      voiceRecorder.stop();
      return;
    }
    void startVoiceRecording();
  };
  attachMediaButton.onclick = () => mediaInput.click();
  mediaInput.onchange = () => {
    const [file] = mediaInput.files || [];
    mediaInput.value = "";
    if (file) void sendConversationMedia(conversationId, file, composeStatus, thread, mediaControls);
  };
  cameraButton.onclick = () => { void openConversationCamera(); };
  modal.querySelector("#chat-compose").onsubmit = async event => {
    event.preventDefault();
    const input = modal.querySelector("#chat-message");
    const body = input.value.trim();
    if (!body) return;
    const { error } = await supabaseClient.from("messages").insert({
      conversation_id: conversationId,
      sender_id: state.user.id,
      body
    });
    if (error) {
      alert(translateText("Message non envoyé : ") + error.message);
      return;
    }
    input.value = "";
    await loadConversationMessages(conversationId, thread);
    await refreshMessagesUnreadBadge();
  };

  const readError = await markConversationRead(conversationId);
  if (readError) {
    composeStatus.textContent = translateText("Impossible de marquer cette discussion comme lue : ") + readError.message;
  }
  await refreshMessagesUnreadBadge();
  await loadConversationMessages(conversationId, thread);
  if (!modal.isConnected) return;
  state.activeChatChannel = supabaseClient
    .channel(`munu-chat-${conversationId}`)
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "messages",
      filter: `conversation_id=eq.${conversationId}`
    }, () => void loadConversationMessages(conversationId, thread))
    .on("postgres_changes", {
      event: "UPDATE",
      schema: "public",
      table: "messages",
      filter: `conversation_id=eq.${conversationId}`
    }, () => void loadConversationMessages(conversationId, thread))
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "message_deletions",
      filter: `user_id=eq.${state.user.id}`
    }, () => void loadConversationMessages(conversationId, thread))
    .subscribe();
}

function openConversationMediaViewer({ message, kind, path, url, conversationId, thread, composeStatus }) {
  const isOwner = message.sender_id === state.user.id;
  const mediaTitle = translateText(kind === "image" ? "Photo partagée" : "Vidéo partagée");
  const mediaMarkup = kind === "image"
    ? `<img class="chat-media-viewer-image" src="${escapeHTML(url)}" alt="${escapeHTML(mediaTitle)}">`
    : `<video class="chat-media-viewer-video" src="${escapeHTML(url)}" controls playsinline autoplay></video>`;
  const viewer = createModal(translateText("Aperçu du média"), `
    <div class="chat-media-viewer-stage">${mediaMarkup}</div>
    <p class="chat-media-viewer-status" role="status" aria-live="polite"></p>`);
  viewer.classList.add("chat-media-viewer-backdrop");
  const modal = viewer.querySelector(".modal");
  modal.classList.add("chat-media-viewer-modal");
  modal.querySelector(".modal-grip").remove();
  const header = modal.querySelector(".modal-heading");
  header.classList.add("chat-media-viewer-header");

  const menuButton = document.createElement("button");
  menuButton.className = "chat-media-viewer-menu-button";
  menuButton.type = "button";
  menuButton.setAttribute("aria-label", translateText("Plus d’options"));
  menuButton.setAttribute("aria-haspopup", "menu");
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.innerHTML = icon("more", 23);
  const closeButton = header.querySelector(".modal-close");
  header.insertBefore(menuButton, closeButton);

  const actionMenu = document.createElement("div");
  actionMenu.className = "chat-media-viewer-menu";
  actionMenu.setAttribute("role", "menu");
  actionMenu.setAttribute("aria-label", translateText("Options du média"));
  actionMenu.hidden = true;
  const deleteLabel = translateText(isOwner ? "Supprimer pour tous" : "Supprimer pour moi");
  actionMenu.innerHTML = `
    <button type="button" role="menuitem" data-media-action="download">${icon("download", 18)}<span>${escapeHTML(translateText("Télécharger"))}</span></button>
    <button type="button" role="menuitem" data-media-action="share">${icon("share", 18)}<span>${escapeHTML(translateText("Partager"))}</span></button>
    <button class="danger" type="button" role="menuitem" data-media-action="delete">${icon("trash", 18)}<span>${escapeHTML(deleteLabel)}</span></button>`;
  header.appendChild(actionMenu);

  const status = modal.querySelector(".chat-media-viewer-status");
  const video = modal.querySelector(".chat-media-viewer-video");
  const closeViewer = () => {
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    viewer.remove();
  };
  const hideMenu = () => {
    actionMenu.hidden = true;
    menuButton.setAttribute("aria-expanded", "false");
  };
  const fileName = path.split("/").pop().replace(/[^a-zA-Z0-9._-]/g, "_")
    || `munu-${kind}-${Date.now()}.${kind === "image" ? "jpg" : "mp4"}`;
  const fetchMediaFile = async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.blob();
  };
  const downloadMedia = async () => {
    const blob = await fetchMediaFile();
    const objectUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement("a");
    downloadLink.href = objectUrl;
    downloadLink.download = fileName;
    downloadLink.hidden = true;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    status.textContent = translateText("Téléchargement démarré.");
  };
  const shareMedia = async () => {
    if (typeof navigator.share === "function") {
      const blob = await fetchMediaFile();
      const file = new File([blob], fileName, { type: blob.type || (kind === "image" ? "image/jpeg" : "video/mp4") });
      const shareData = {
        title: mediaTitle,
        text: mediaTitle,
        url
      };
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        delete shareData.url;
        shareData.files = [file];
      }
      try {
        await navigator.share(shareData);
        status.textContent = shareData.files
          ? translateText("Partage terminé.")
          : translateText("Le lien partagé est temporaire (24 heures).");
      } catch (error) {
        if (error.name !== "AbortError") throw error;
      }
      return;
    }
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
      status.textContent = translateText("Lien temporaire copié (valable 24 heures).");
      return;
    }
    throw new Error(translateText("Le partage n’est pas pris en charge par ce navigateur."));
  };
  const deleteMedia = async () => {
    if (isOwner) {
      const confirmation = translateText(kind === "image"
        ? "Supprimer cette photo pour tout le monde ?"
        : "Supprimer cette vidéo pour tout le monde ?");
      if (!window.confirm(confirmation)) return;
      const { data, error } = await supabaseClient.from("messages")
        .update({ body: "media-deleted" })
        .eq("id", message.id)
        .eq("sender_id", state.user.id)
        .select("id");
      if (error) throw error;
      if (!data || !data.length) throw new Error(translateText("Ce média n’est plus disponible."));
      const { error: storageError } = await supabaseClient.storage.from("munu-chat-media").remove([path]);
      await loadConversationMessages(conversationId, thread);
      await refreshMessagesUnreadBadge();
      closeViewer();
      if (storageError) {
        console.error("Could not remove deleted conversation media from storage:", storageError);
        composeStatus.textContent = translateText("Le média a été supprimé de la conversation, mais son fichier n’a pas pu être effacé : ") + storageError.message;
      } else {
        composeStatus.textContent = "";
      }
      return;
    }

    const { error } = await supabaseClient.from("message_deletions").insert({
      message_id: message.id,
      user_id: state.user.id
    });
    if (error) throw error;
    await loadConversationMessages(conversationId, thread);
    closeViewer();
    composeStatus.textContent = "";
  };
  const runAction = async action => {
    hideMenu();
    status.textContent = "";
    try {
      if (action === "download") await downloadMedia();
      else if (action === "share") await shareMedia();
      else if (action === "delete") await deleteMedia();
    } catch (error) {
      const actionLabel = action === "delete"
        ? translateText(isOwner ? "Impossible de supprimer ce média : " : "Impossible de masquer ce média : ")
        : translateText(action === "download" ? "Impossible de télécharger ce média : " : "Impossible de partager ce média : ");
      console.error("Could not complete conversation media action:", error);
      status.textContent = actionLabel + error.message;
    }
  };

  menuButton.onclick = () => {
    const isOpen = !actionMenu.hidden;
    actionMenu.hidden = isOpen;
    menuButton.setAttribute("aria-expanded", String(!isOpen));
  };
  actionMenu.querySelectorAll("[data-media-action]").forEach(button => {
    button.onclick = () => { void runAction(button.dataset.mediaAction); };
  });
  closeButton.onclick = closeViewer;
  viewer.onclick = event => {
    if (event.target === viewer) closeViewer();
    else if (!header.contains(event.target)) hideMenu();
  };
  viewer.addEventListener("keydown", event => {
    if (event.key === "Escape") closeViewer();
  });
  menuButton.focus();
}

async function loadConversationMessages(conversationId, container) {
  const { data, error } = await supabaseClient.from("messages")
    .select("id, sender_id, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) {
    container.innerHTML = `<p class="scan-error">${escapeHTML(error.message)}</p>`;
    return;
  }
  const messageIds = data.map(message => message.id);
  let hiddenMessageIds = new Set();
  if (messageIds.length) {
    const { data: hiddenMessages, error: hiddenError } = await supabaseClient.from("message_deletions")
      .select("message_id")
      .eq("user_id", state.user.id)
      .in("message_id", messageIds);
    if (hiddenError) {
      container.innerHTML = `<p class="scan-error">${escapeHTML(hiddenError.message)}</p>`;
      return;
    }
    hiddenMessageIds = new Set(hiddenMessages.map(item => item.message_id));
  }
  const visibleMessages = data.filter(message => !hiddenMessageIds.has(message.id));
  const messages = await Promise.all(visibleMessages.map(async message => {
    let bodyMarkup;
    if (message.body.startsWith("voice-note:")) {
      const path = message.body.slice("voice-note:".length);
      const { data: signedUrl, error: signedUrlError } = await supabaseClient.storage
        .from("munu-voice-notes")
        .createSignedUrl(path, 86400);
      if (signedUrlError) {
        console.error("Could not load a voice note:", signedUrlError);
        bodyMarkup = `<span>${escapeHTML(translateText("Note vocale indisponible"))}</span>`;
      } else {
        bodyMarkup = `<audio class="voice-note-player" controls preload="metadata" aria-label="${escapeHTML(translateText("Note vocale"))}" src="${escapeHTML(signedUrl.signedUrl)}"></audio>`;
      }
    } else if (message.body.startsWith("media-message:")) {
      const [, kind, ...pathSegments] = message.body.split(":");
      const path = pathSegments.join(":");
      if (!path || !["image", "video"].includes(kind)) {
        bodyMarkup = `<div class="chat-media-unavailable">${escapeHTML(translateText("Média indisponible"))}</div>`;
      } else {
        try {
          const { data: signedUrl, error: signedUrlError } = await supabaseClient.storage
            .from("munu-chat-media")
            .createSignedUrl(path, 86400);
          if (signedUrlError) throw signedUrlError;
          if (!signedUrl || !signedUrl.signedUrl) throw new Error("No signed media URL was returned.");
          const mediaLabel = translateText(kind === "image" ? "Ouvrir la photo partagée" : "Ouvrir la vidéo partagée");
          bodyMarkup = kind === "image"
            ? `<button class="chat-media-open" type="button" aria-label="${escapeHTML(mediaLabel)}" data-message-id="${escapeHTML(message.id)}" data-media-kind="${kind}" data-media-path="${escapeHTML(path)}" data-media-url="${escapeHTML(signedUrl.signedUrl)}"><span class="chat-media-frame"><img class="chat-image-message" src="${escapeHTML(signedUrl.signedUrl)}" alt="${escapeHTML(translateText("Photo partagée"))}"></span></button>`
            : `<button class="chat-media-open" type="button" aria-label="${escapeHTML(mediaLabel)}" data-message-id="${escapeHTML(message.id)}" data-media-kind="${kind}" data-media-path="${escapeHTML(path)}" data-media-url="${escapeHTML(signedUrl.signedUrl)}"><span class="chat-media-frame"><video class="chat-video-message" muted playsinline preload="metadata" src="${escapeHTML(signedUrl.signedUrl)}"></video><span class="chat-media-play">${icon("play", 25)}</span></span></button>`;
        } catch (mediaError) {
          console.error("Could not load conversation media:", mediaError);
          bodyMarkup = `<div class="chat-media-unavailable">${escapeHTML(translateText("Média indisponible"))}</div>`;
        }
      }
    } else if (message.body === "media-deleted") {
      bodyMarkup = escapeHTML(translateText("Ce média a été supprimé."));
    } else {
      bodyMarkup = escapeHTML(message.body);
    }
    const messageDirection = message.sender_id === state.user.id ? "outgoing" : "incoming";
    const isMediaMessage = message.body.startsWith("media-message:");
    const messageClass = isMediaMessage
      ? `chat-media-message ${messageDirection}`
      : `message-bubble ${messageDirection} ${message.body.startsWith("voice-note:") ? "audio-message" : ""}`;
    return `<div class="${messageClass}">
      ${bodyMarkup}
      <small>${new Date(message.created_at).toLocaleTimeString(state.language === "en" ? "en" : "fr", { hour: "2-digit", minute: "2-digit" })}</small>
    </div>`;
  }));
  container.innerHTML = messages.join("") || `<p class="scan-empty-copy">${escapeHTML(translateText("Aucun message. Envoyez le premier !"))}</p>`;
  container.querySelectorAll(".chat-media-open").forEach(button => {
    button.onclick = () => {
      const message = visibleMessages.find(item => item.id === button.dataset.messageId);
      if (!message) return;
      openConversationMediaViewer({
        message,
        kind: button.dataset.mediaKind,
        path: button.dataset.mediaPath,
        url: button.dataset.mediaUrl,
        conversationId,
        thread: container,
        composeStatus: container.closest(".chat-modal")?.querySelector("#chat-compose-status")
      });
    };
  });
  container.querySelectorAll(".chat-image-message, .chat-video-message").forEach(media => {
    media.addEventListener("error", () => {
      const fallback = document.createElement("div");
      fallback.className = "chat-media-unavailable";
      fallback.textContent = translateText("Média indisponible");
      const openButton = media.closest(".chat-media-open");
      if (openButton) openButton.replaceWith(fallback);
      else media.closest(".chat-media-frame").replaceWith(fallback);
    }, { once: true });
  });
  container.scrollTop = container.scrollHeight;
}

function openThemeSettings() {
  const modal = createModal("Apparence", `
    <p class="theme-description">Personnalisez l’apparence de Munu sur cet appareil.</p>
    <div class="theme-options">
      <button class="theme-option" data-theme-choice="light"><span class="theme-preview theme-preview-light"></span><strong>Clair</strong><span class="theme-radio"></span></button>
      <button class="theme-option" data-theme-choice="dark"><span class="theme-preview theme-preview-dark"></span><strong>Sombre</strong><span class="theme-radio"></span></button>
    </div>`);
  const setSelected = () => modal.querySelectorAll(".theme-option").forEach(button => {
    button.classList.toggle("selected", button.dataset.themeChoice === state.theme);
  });
  modal.querySelectorAll(".theme-option").forEach(button => button.onclick = () => {
    state.theme = button.dataset.themeChoice;
    applyTheme();
    setSelected();
  });
  setSelected();
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
}

async function openFriendPicker(messagesModal) {
  const picker = createModal("Nouvelle discussion", `
    <p class="theme-description">${translateText("Choisir un ami")}</p>
    <div class="friend-picker-list" id="friend-picker-list"><p class="scan-empty-copy">${translateText("Chargement de vos amis...")}</p></div>`);
  const container = picker.querySelector("#friend-picker-list");
  const { data, error } = await supabaseClient.rpc("list_my_friends");
  if (error) {
    container.innerHTML = `<p class="scan-error">${escapeHTML(translateText("Impossible de charger la liste d’amis : "))}${escapeHTML(error.message)}</p>`;
    return;
  }
  const friends = Array.isArray(data) ? data : [];
  if (!friends.length) {
    container.innerHTML = `<p class="scan-empty-copy">${escapeHTML(translateText("Ajoutez un ami pour commencer une discussion."))}</p>`;
    return;
  }
  let friendsWithAvatars;
  try {
    friendsWithAvatars = await Promise.all(friends.map(async friend => ({
      ...friend,
      avatarUrl: await resolveAvatarUrl(friend.avatar_url) || avatar(friend.display_name)
    })));
  } catch (avatarError) {
    container.innerHTML = `<p class="scan-error">${escapeHTML(avatarError.message)}</p>`;
    return;
  }
  if (!picker.isConnected) return;
  container.innerHTML = friendsWithAvatars.map((friend, index) => `
    <button class="friend-picker-row" type="button" data-friend-index="${index}">
      <img src="${escapeHTML(friend.avatarUrl)}" alt="">
      <strong>${escapeHTML(friend.display_name)}</strong>
      <span aria-hidden="true">›</span>
    </button>`).join("");
  container.querySelectorAll("[data-friend-index]").forEach(button => {
    button.onclick = () => {
      const friend = friendsWithAvatars[Number(button.dataset.friendIndex)];
      if (!friend) return;
      picker.remove();
      messagesModal.remove();
      document.body.classList.remove("chat-open");
      void openConversation({
        id: friend.user_id,
        name: friend.display_name,
        avatarUrl: friend.avatarUrl,
        seed: friend.display_name
      });
    };
  });
}

async function openMessages() {
  const searchLabel = translateText("Rechercher un nom ou un mot-clé...");
  const modal = createModal("Messages", `
    <label class="messages-searchbar">
      ${icon("search", 18)}
      <input id="messages-search" type="search" maxlength="120" autocomplete="off"
        placeholder="${escapeHTML(searchLabel)}" aria-label="${escapeHTML(searchLabel)}">
    </label>
    <p class="messages-search-status" id="conversation-search-status" role="status" aria-live="polite"></p>
    <div id="conversation-list"><p class="scan-empty-copy">Chargement des discussions...</p></div>`);
  modal.classList.add("messages-fullscreen");
  modal.querySelector(".modal").classList.add("messages-modal");
  modal.querySelector(".modal-grip").remove();
  const header = modal.querySelector(".modal-heading");
  header.classList.add("messages-header");
  header.querySelector("h2").remove();
  header.insertAdjacentHTML("afterbegin", brandMarkup());
  modal.querySelector(".messages-modal").insertAdjacentHTML("beforeend", `
    <button class="messages-compose-fab" id="messages-compose" type="button"
      aria-label="${escapeHTML(translateText("Nouvelle discussion"))}" title="${escapeHTML(translateText("Nouvelle discussion"))}">
      ${icon("plus", 25)}
    </button>`);
  document.body.classList.add("chat-open");
  let conversations = [];
  let conversationsLoaded = false;
  let messageMatches = new Set();
  let searchRequestId = 0;
  let searchTimer = null;
  const container = modal.querySelector("#conversation-list");
  const searchInput = modal.querySelector("#messages-search");
  const searchStatus = modal.querySelector("#conversation-search-status");
  const closeMessages = () => {
    if (searchTimer) window.clearTimeout(searchTimer);
    searchRequestId += 1;
    document.body.classList.remove("chat-open");
  };
  modal.querySelector(".modal-close").addEventListener("click", closeMessages);
  modal.addEventListener("click", event => {
    if (event.target === modal) closeMessages();
  });
  const searchConversations = () => {
      if (searchTimer) window.clearTimeout(searchTimer);
      const requestId = ++searchRequestId;
      const query = searchInput.value.trim();
      const terms = getConversationMessageSearchTerms(query);
      const totalTerms = query.split(/\s+/).filter(term => term.length >= 2).length;
      const termsTruncated = totalTerms > terms.length;
      messageMatches = new Set();

      if (!query) {
        searchStatus.textContent = "";
        filterConversationRows(container, messageMatches);
        return;
      }
      if (!terms.length) {
        searchStatus.textContent = translateText("Saisissez au moins 2 caractères pour chercher dans les messages.");
        filterConversationRows(container, messageMatches);
        return;
      }
      if (!conversationsLoaded) {
        searchStatus.textContent = translateText("Chargement des discussions...");
        filterConversationRows(container, messageMatches, true);
        return;
      }

      searchStatus.textContent = translateText("Recherche dans les messages...");
      filterConversationRows(container, messageMatches, true);
      searchTimer = window.setTimeout(async () => {
        try {
          const matches = await searchConversationMessages(terms, conversations);
          if (requestId !== searchRequestId || !container.isConnected) return;
          messageMatches = matches;
          filterConversationRows(container, messageMatches);
          searchStatus.textContent = termsTruncated
            ? translateText("Seuls les 6 premiers mots-clés sont recherchés.")
            : "";
        } catch (error) {
          if (requestId !== searchRequestId || !container.isConnected) return;
          filterConversationRows(container, messageMatches);
          searchStatus.textContent = translateText("Impossible de rechercher dans les messages : ") + error.message;
        }
      }, 300);
  };
  searchInput.addEventListener("input", searchConversations);
  modal.querySelector("#messages-compose").onclick = () => { void openFriendPicker(modal); };
  const { data, error } = await supabaseClient.rpc("list_my_conversations");
  if (error) {
    if (!container.isConnected) return;
    container.innerHTML = `<p class="scan-error">${escapeHTML(error.message)}</p>`;
    conversationsLoaded = true;
    searchStatus.textContent = "";
    return;
  }
  if (!container.isConnected) return;
  conversations = Array.isArray(data) ? data : [];
  conversationsLoaded = true;
  updateMessagesUnreadBadge(conversations);
  await renderConversationList(container, conversations);
  if (searchInput.value.trim()) searchConversations();
}

async function initializeMunu() {
  applyLanguageMetadata();
  if (!supabaseClient) {
    landing();
    return;
  }
  supabaseClient.auth.onAuthStateChange((event, session) => {
    const previousUser = state.user;
    state.user = session ? session.user : null;
    if (event === "SIGNED_OUT") {
      state.backgroundLocationEnabled = false;
      state.backgroundLocationStatusMessage = "";
      const preferenceKey = backgroundLocationPreferenceKey(previousUser && previousUser.id);
      if (preferenceKey) localStorage.removeItem(preferenceKey);
      stopNearbyWatch();
      void stopBackgroundLocationTracking().catch(error => {
        console.error("Could not stop background location after sign-out:", error);
      });
      state.location = null;
      state.nearbyProfiles = [];
      landing();
    }
  });
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    landing();
    alert(translateText("Impossible de vérifier la session : ") + error.message);
    return;
  }
  if (!data.session) {
    landing();
    return;
  }
  state.user = data.session.user;
  try {
    try {
      await loadProfileFromSupabase();
      dashboard();
    } catch (loadError) {
      if (loadError.code !== "PGRST116" || !loadSignupMetadata(state.user)) throw loadError;
      await saveProfileToSupabase();
      dashboard();
    }
  } catch (loadError) {
    state.user = null;
    landing();
    alert(translateText("Impossible de charger votre profil : ") + loadError.message);
  }
}

initializeMunu();
