type VisibilityHandler = (isVisible: boolean) => void;

class VisibilityManager {
    private observer: IntersectionObserver | null = null;
    private handlers = new Map<Element, Set<VisibilityHandler>>();

    private ensureObserver(): void {
        if (this.observer || typeof IntersectionObserver === 'undefined') return;

        this.observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    const set = this.handlers.get(entry.target);
                    if (!set) continue;
                    set.forEach((fn) => fn(entry.isIntersecting));
                }
            },
            {
                // Screen par aane se 80px pehle hi warm-up kar lega
                rootMargin: '80px 0px',
                threshold: 0.01,
            }
        );
    }

    observe(el: Element, handler: VisibilityHandler): () => void {
        this.ensureObserver();
        let set = this.handlers.get(el);
        if (!set) {
            set = new Set();
            this.handlers.set(el, set);
            this.observer?.observe(el);
        }
        set.add(handler);

        return () => {
            const current = this.handlers.get(el);
            if (!current) return;
            current.delete(handler);
            if (current.size === 0) {
                this.handlers.delete(el);
                this.observer?.unobserve(el);
            }
        };
    }
}

export const visibility = new VisibilityManager();