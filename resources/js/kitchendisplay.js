/*
 * Kitchen Display System
 *
 * Data attributes:
 * - data-control="kitchen-display" - enables the widget on an element
 * - data-view-mode="board|list"
 * - data-poll-interval="5" - auto-refresh interval in seconds (1-60)
 */
;(function () {
    "use strict";

    class KitchenDisplay {
        constructor(element, options) {
            this.el = element
            this.options = options
            this.isRefreshing = false
            this.pollIntervalId = null

            this.onVisibilityChange = this.onVisibilityChange.bind(this)
            this.onBeforeUnload = this.onBeforeUnload.bind(this)

            this.init()
        }

        init() {
            this.initDropdownHandlers()
            this.initViewPreference()

            ti.on(document, 'click.kitchenDisplay', '[data-control="refresh-items"]', (event, el) => this.onRefreshButtonClick(event, el))
            ti.on(document, 'click.kitchenDisplay', '[data-toggle="full-screen"]', (event, el) => this.onToggleFullscreen(event, el))
            ti.on(document, 'click.kitchenDisplay', '[data-control="switch-view"]', (event, el) => this.onSwitchView(event, el))

            if (localStorage.getItem('kitchenDisplayFullPage') === 'true') {
                document.body.classList.add('kitchen-display-full-page')
            }

            ti.on(this.el, 'click', '[data-control="wait-time"]', (event, el) => this.onWaitTimeClick(event, el))
            ti.on(this.el, 'click', '[data-control="save-custom-time"]', (event, el) => this.onSaveCustomTimeClick(event, el))
            ti.on(this.el, 'submit', '.modal form', (event, el) => this.onSaveCustomTimeClick(event, el))
            ti.on(this.el, 'click', '[data-control="item-status"]', (event, el) => this.onStatusUpdateClick(event, el))
            ti.on(this.el, 'click', '[data-toggle="card-expand"]', (event, el) => this.onExpandCardClick(event, el))

            let pollSeconds = parseInt(this.options.pollInterval, 10)
            if (isNaN(pollSeconds)) {
                pollSeconds = 5
            }
            pollSeconds = Math.max(1, Math.min(60, pollSeconds))
            this.pollMs = pollSeconds * 1000

            document.addEventListener('visibilitychange', this.onVisibilityChange)
            this.startPolling()

            window.addEventListener('beforeunload', this.onBeforeUnload)
        }

        dispose() {
            this.stopPolling()
            document.removeEventListener('visibilitychange', this.onVisibilityChange)
            window.removeEventListener('beforeunload', this.onBeforeUnload)
            ti.off(document, '.kitchenDisplay')
            ti.off(this.el)
            ti.widget.forget(this.el, 'kitchenDisplay')
        }

        onBeforeUnload() {
            this.dispose()
        }

        onVisibilityChange() {
            if (document.hidden) {
                this.stopPolling()
            } else {
                this.refresh()
                this.startPolling()
            }
        }

        refresh(callback) {
            if (this.isRefreshing) return

            this.isRefreshing = true
            this.refreshItemsWithScrollRestore(() => {
                this.isRefreshing = false
                if (callback) callback()
            })
        }

        startPolling() {
            if (this.pollIntervalId) return

            this.pollIntervalId = setInterval(() => this.refresh(), this.pollMs)
        }

        stopPolling() {
            if (this.pollIntervalId) {
                clearInterval(this.pollIntervalId)
                this.pollIntervalId = null
            }
        }

        initDropdownHandlers() {
            // Raise z-index when dropdown opens to prevent it from being hidden behind adjacent cards
            ti.on(this.el, 'show.bs.dropdown', '.dropdown', (event, el) => {
                const card = el.closest('.order-card')
                if (!card) return
                card.classList.add('dropdown-open')
                card.style.zIndex = '999'
            })

            // Reset z-index when dropdown closes
            ti.on(this.el, 'hide.bs.dropdown', '.dropdown', (event, el) => {
                const card = el.closest('.order-card')
                if (!card) return
                card.classList.remove('dropdown-open')
                card.style.zIndex = ''
            })
        }

        onStatusUpdateClick(event, el) {
            ti.request('onUpdateOrderStatus', {
                data: {
                    itemId: ti.utils.data(el, 'item-id'),
                    statusId: ti.utils.data(el, 'status-id'),
                },
            }).catch(() => {})
        }

        initViewPreference() {
            const currentView = this.options.viewMode
            const otherView = currentView == 'board' ? 'list' : 'board'
            document.querySelectorAll('button[data-view="'+currentView+'"]').forEach((btn) => btn.classList.add('d-none'))
            document.querySelectorAll('button[data-view="'+otherView+'"]').forEach((btn) => btn.classList.remove('d-none'))
        }

        onSwitchView(event, el) {
            ti.request('onViewToggle', {
                data: {
                    view: ti.utils.data(el, 'view'),
                },
            }).catch(() => {})
        }

        onToggleFullscreen() {
            const body = document.body
            const isFullscreen = body.classList.contains('kitchen-display-fullscreen')
            const isFullPage = body.classList.contains('kitchen-display-full-page')

            if (!isFullscreen && !isFullPage) {
                body.classList.add('kitchen-display-full-page')
                localStorage.setItem('kitchenDisplayFullPage', 'true')
            } else if (!isFullscreen && isFullPage) {
                body.classList.add('kitchen-display-fullscreen')
                if (document.documentElement.requestFullscreen) {
                    document.documentElement.requestFullscreen()
                }
            } else if (isFullscreen && isFullPage) {
                body.classList.remove('kitchen-display-full-page', 'kitchen-display-fullscreen')
                localStorage.setItem('kitchenDisplayFullPage', 'false')
                if (document.exitFullscreen) {
                    document.exitFullscreen()
                }
            }
        }

        onWaitTimeClick(event, el) {
            ti.request('onUpdateWaitTime', {
                data: {
                    itemId: ti.utils.data(el, 'item-id'),
                    minutes: ti.utils.data(el, 'minutes'),
                },
            }).catch(() => {})
        }

        onSaveCustomTimeClick(event, el) {
            event.preventDefault()

            const form = el.closest('form'),
                modalEl = form ? form.closest('.modal') : null

            if (!form)
                return

            const data = {
                itemId: form.querySelector('[name="itemId"]')?.value,
                customTime: form.querySelector('[name="customTime"]')?.value,
            }

            // The refreshed board replaces the dialog, so close it before sending.
            const send = () => {
                ti.request('onUpdateWaitTime', {data}).catch(() => {})
            }

            const modal = modalEl && window.bootstrap ? bootstrap.Modal.getInstance(modalEl) : null
            if (modal && modalEl.classList.contains('show')) {
                modalEl.addEventListener('hidden.bs.modal', send, {once: true})
                modal.hide()
            } else {
                send()
            }
        }

        onExpandCardClick(event, el) {
            const itemsContainer = this.el.querySelector(el.dataset.expandTarget)

            el.classList.toggle('expanded')
            if (itemsContainer) this.slideToggle(itemsContainer, 200)
        }

        // Height animation equivalent to jQuery's .slideToggle(duration)
        slideToggle(target, duration) {
            if (target._slideAnimation) target._slideAnimation.cancel()

            const opening = getComputedStyle(target).display === 'none'
            if (opening) ti.utils.show(target)

            const height = target.scrollHeight+'px'
            const frames = [
                {height: '0px', paddingTop: '0px', paddingBottom: '0px', overflow: 'hidden'},
                {height, overflow: 'hidden'},
            ]

            const animation = target.animate(opening ? frames : frames.slice().reverse(), {duration, easing: 'ease'})
            target._slideAnimation = animation
            animation.onfinish = () => {
                target._slideAnimation = null
                if (!opening) ti.utils.hide(target)
            }
        }

        onRefreshButtonClick(event, btn) {
            if (this.isRefreshing) return

            const icon = btn.querySelector('i')
            btn.disabled = true
            btn.classList.add('disabled')
            if (icon) icon.classList.add('fa-spin')

            this.refresh(() => {
                btn.disabled = false
                btn.classList.remove('disabled')
                if (icon) icon.classList.remove('fa-spin')
            })
        }

        refreshItemsWithScrollRestore(callback) {
            const container = this.el

            // Store current scroll positions before DOM update
            const scrollTop = window.scrollY
            const board = container.querySelector('[data-control="kitchen-display-board"]')
            const scrollLeft = board ? board.scrollLeft : 0
            const list = container.querySelector('[data-control="kitchen-display-list"]')
            const listScrollTop = list ? list.scrollTop : 0
            const boardContainer = container.querySelector('[data-view-container="board"]')
            const currentView = (boardContainer && boardContainer.classList.contains('d-none')) ? 'list' : 'board'

            // Save scroll positions of individual column order lists
            const columnScrollTops = board
                ? Array.from(board.querySelectorAll('.order-list')).map((el) => el.scrollTop)
                : []

            try {
                ti.request('onRefreshOrders').then(() => {
                    // Restore scroll positions after content is rendered
                    window.scrollTo(window.scrollX, scrollTop)
                    if (currentView === 'board') {
                        const newBoard = container.querySelector('[data-control="kitchen-display-board"]')
                        if (newBoard) {
                            newBoard.scrollLeft = scrollLeft
                            newBoard.querySelectorAll('.order-list').forEach((el, i) => {
                                if (columnScrollTops[i] !== undefined) el.scrollTop = columnScrollTops[i]
                            })
                        }
                    } else {
                        const newList = container.querySelector('[data-control="kitchen-display-list"]')
                        if (newList) newList.scrollTop = listScrollTop
                    }
                    if (callback) callback()
                }, () => {
                    if (callback) callback()
                })
            } catch (e) {
                if (callback) callback()
            }
        }
    }

    KitchenDisplay.DEFAULTS = {
        viewMode: 'board',
        pollInterval: 5,
    }

    ti.widget('kitchenDisplay', KitchenDisplay, {
        selector: '[data-control="kitchen-display"]',
    })
})();
