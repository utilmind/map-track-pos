// Inlined by the build so the first paint does not depend on any map library.
window.demoState = (() => {
    const tabs = [...document.querySelectorAll('[role=tab]')]
    const stage = document.querySelector('.stage')
    const settingsForm = document.querySelector('.modes')
    const { showHash, rotate, format } = settingsForm.elements
    const prefix = 'map-track-pos.demo.'
    const key = prefix + 'pos'
    const params = new URL(location.href).searchParams
    const hash = location.hash.split('&', 1)[0]

    // The map owns the URL. FormSaver only manages the toolbar.
    const settings = window.jQuery?.(settingsForm).initFormSaver?.({
        storageKey: prefix + 'settings', noUseHash: true, debounceMs: 0
    })
    const savedEngine = settingsForm.elements.engine.value
    const requested = params.get('engine') || savedEngine
    const engine = tabs.find(tab => tab.id === requested)?.id || 'leaflet2'
    let stored
    try {
        stored = localStorage.getItem(key)
    } catch {
        // Shared links also work when storage is blocked.
    }
    const position = hash || stored?.split('|')[0] || ''
    if (params.has('rotate')) {
        rotate.checked = params.get('rotate') === '1'
    }
    if (hash) {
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
        document.querySelector('#copy').hidden = !showHash.checked
        document.querySelector('label[for=hash]').textContent = showHash.checked ? 'URL hash' : 'localStorage · ' + key
        document.querySelector('#hint').textContent = !showHash.checked
            ? 'Move the map, then reload to restore your view in this browser.'
            : center
                ? 'Reopen the link to restore the same center and zoom.'
                : 'Open the link on a different screen to fit the saved area.'
    }

    const centerZoom = position ? !position.includes('x') : format.value === 'center'
    select(engine)
    updateFormat(centerZoom)
    document.querySelector('main').classList.add('ready')
    return {
        tabs, stage, settingsForm, settings, key, engine, savedEngine,
        hash, position, centerZoom, select, updateFormat
    }
})()
