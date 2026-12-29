// Inlined by the build so the first paint does not depend on any map library.
window.demoState = (() => {
    const tabs = [...document.querySelectorAll('[role=tab]')]
    const stage = document.querySelector('.stage')
    const settingsForm = document.querySelector('.modes')
    const showHash = document.getElementById('show-hash')
    const { rotate, format } = settingsForm.elements
    const prefix = 'map-track-pos.demo.'
    const key = prefix + 'pos'
    const params = new URL(location.href).searchParams
    const [hash, ...parts] = location.hash.split('&')
    const includeFilters = document.querySelector('#include-filters')
    const fields = new Set([...settingsForm.elements].map(field => field.name).filter(Boolean))
    const filters = new URLSearchParams()
    let hashSuffix = ''
    // Keep unrelated parameters byte-for-byte, even if the hash is temporarily hidden.
    for (const part of parts) {
        const pair = new URLSearchParams(part)
        const name = pair.keys().next().value
        if (window.FormSaver && fields.has(name)) {
            filters.set(name, pair.get(name))
        } else {
            hashSuffix += '&' + part
        }
    }
    // Sharing is opt-in per link. The unnamed checkbox stays out of the local draft.
    includeFilters.checked = filters.size > 0
    const settings = window.FormSaver?.init(settingsForm, {
        storageKey: prefix + 'settings', debounceMs: 0
    })
    const savedEngine = settingsForm.elements.engine.value
    const requested = filters.get('engine') || params.get('engine') || savedEngine
    const engine = tabs.find(tab => tab.id === requested)?.id || 'leaflet2'
    let stored
    try {
        stored = localStorage.getItem(key)
    } catch {
        // Shared links also work when storage is blocked.
    }
    const position = hash || stored?.split('|')[0] || ''
    if (filters.has('rotate') || params.has('rotate')) {
        rotate.checked = (filters.get('rotate') ?? params.get('rotate')) === '1'
    }
    if (hash || includeFilters.checked) {
        showHash.checked = true
    }

    function select(engine) {
        stage.dataset.engine = engine
        rotate.closest('.rotation').hidden = !engine.startsWith('leaflet')
        for (const tab of tabs) {
            const selected = tab.id === engine
            document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected
            tab.setAttribute('aria-selected', String(selected))
            tab.tabIndex = selected ? 0 : -1
        }
    }

    function updateFormat(center) {
        stage.classList.toggle('bounds', !center)
        format.value = center ? 'center' : 'bounds'
        includeFilters.disabled = !showHash.checked || !settings
        document.querySelector('#copy').hidden = !showHash.checked
        document.querySelector('label[for=hash]').textContent = showHash.checked ? 'URL hash' : 'localStorage · ' + key
        document.querySelector('#hint').textContent = !showHash.checked
            ? 'Move the map, then reload to restore your view in this browser.'
            : center
                ? 'Reopen the link to restore the same center and zoom.'
                : 'Open the link on a different screen to fit the saved area.'
    }

    // A saved view or a shared coordinate prefix determines its own format.
    const centerZoom = position
        ? !position.includes('x')
        : (filters.get('format') || format.value) === 'center'
    select(engine)
    updateFormat(centerZoom)
    document.querySelector('main').classList.add('ready')
    return {
        tabs, stage, settingsForm, settings, key, engine, savedEngine,
        hash, hashSuffix, showHash, includeFilters, position, centerZoom, select, updateFormat
    }
})()
