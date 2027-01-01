/** Stummschalter: Kopfbereich und Kampfleiste zeigen denselben Zustand. */
export function bindSoundToggles(audio, root = document) {
    const buttons = [...root.querySelectorAll('.sound-toggle')];
    const sync = () => buttons.forEach((button) => {
        button.setAttribute('aria-pressed', String(audio.isMuted()));
        button.title = audio.isMuted() ? 'Ton einschalten' : 'Ton ausschalten';
    });
    buttons.forEach((button) => button.addEventListener('click', () => {
        audio.setMuted(!audio.isMuted());
        sync();
    }));
    sync();
}
