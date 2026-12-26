// Inlined by the build so the first paint does not depend on any map library.
window.demoState = (() => {
    const tabs = [...document.querySelectorAll('[role=tab]')]
    const stage = document.querySelector('.stage')
    const showHash = document.querySelector('#show-hash')
    const prefix = 'map-track-pos.demo.'
    const key = prefix + 'pos'
    const requested = new URL(location.href).searchParams.get('engine')
    const hash = location.hash.split('&', 1)[0]
    let savedEngine, stored, preference

    try {
        savedEngine = localStorage.getItem(prefix + 'engine')
        preference = localStorage.getItem(prefix + 'showHash')
        stored = localStorage.getItem(key)
        // Older demos remembered the engine only in storage-only mode.
        if (!stored && savedEngine && tabs.some(tab => tab.id === savedEngine)) {
            stored = localStorage.getItem(prefix + savedEngine)
            if (stored) {
                localStorage.setItem(key, stored)
            }
        }
    } catch {
        // A shared link also works when storage is blocked.
    }

    const engine = tabs.find(tab => tab.id === (requested || savedEngine))?.id || 'leaflet2'
    const position = hash || stored?.split('|')[0] || ''
    showHash.checked = Boolean(hash) || (preference === null ? !savedEngine : preference !== 'false')

    function select(engine) {
        stage.dataset.engine = engine
        for (const tab of tabs) {
            const selected = tab.id === engine
            document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected
            tab.setAttribute('aria-selected', String(selected))
            tab.tabIndex = selected ? 0 : -1
        }
    }

    function updateFormat(center) {
        stage.classList.toggle('bounds', !center)
        document.querySelector(center ? '[value=center]' : '[value=bounds]').checked = true
        document.querySelector('#copy').hidden = !showHash.checked
        document.querySelector('label[for=hash]').textContent = showHash.checked ? 'URL hash' : 'localStorage · ' + key
        document.querySelector('#hint').textContent = !showHash.checked
            ? 'Move the map, then reload to restore your view in this browser.'
            : center
                ? 'Reopen the link to restore the same center and zoom.'
                : 'Open the link on a different screen to fit the saved area.'
    }

    const centerZoom = !position.includes('x')
    select(engine)
    updateFormat(centerZoom)
    document.querySelector('main').classList.add('ready')
    return {
        tabs, stage, showHash, prefix, key, engine, savedEngine,
        hash, position, centerZoom, select, updateFormat
    }
})()
