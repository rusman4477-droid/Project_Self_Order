import { useEffect, useId, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowLeft,
  BadgeX,
  Minus,
  PencilLine,
  Plus,
  Search,
  ShoppingBag,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  BottomSheet,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Skeleton,
} from '../components'
import { useCartStore } from '../hooks/useCartStore'
import { useMenuCatalog } from '../hooks/useMenuCatalog'
import type { ActiveTable, MenuProduct } from '../services/customerData'
import { getActiveTables } from '../services/customerData'
import { teks } from '../teks/id'
import {
  CUSTOMER_NAME_MAX_LENGTH,
  customerNameLength,
  getCustomerSession,
  normalizeCustomerName,
  saveCustomerSession,
} from '../utils/customerSession'
import type { CustomerSession } from '../utils/customerSession'
import { formatRupiah } from '../utils/format'
import { getActiveOrderToken } from '../utils/activeOrder'
import './MenuPage.css'

function getMenuImageUrl(imagePath: string | null): string | null {
  if (!imagePath) return null

  try {
    const url = new URL(imagePath)
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return imagePath
    }
  } catch {
    const projectUrl = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '')
    const segments = imagePath.split('/').filter(Boolean)
    if (
      !projectUrl ||
      segments.length === 0 ||
      segments.some((segment) => segment === '.' || segment === '..')
    ) {
      return null
    }

    return `${projectUrl}/storage/v1/object/public/menu-photos/${segments
      .map(encodeURIComponent)
      .join('/')}`
  }

  return null
}

function MenuSkeleton() {
  return (
    <div
      className="menu-skeleton"
      role="status"
      aria-busy="true"
      aria-label={teks.pages.menu.loadingTitle}
    >
      <Skeleton height="2.75rem" />
      <Skeleton width="8rem" height="1.5rem" />
      <div className="menu-skeleton__cards">
        <Skeleton height="14rem" />
        <Skeleton height="14rem" />
      </div>
      <Skeleton width="10rem" height="1.5rem" />
      <Skeleton height="7.5rem" />
      <Skeleton height="7.5rem" />
      <span className="sr-only">{teks.pages.menu.loadingDescription}</span>
    </div>
  )
}

function ProductAction({
  product,
  quantity,
  onAdd,
  onRemove,
  compact,
  cartReady,
}: {
  product: MenuProduct
  quantity: number
  onAdd: () => void
  onRemove: () => void
  compact: boolean
  cartReady: boolean
}) {
  const optionsHintId = useId()

  if (!product.isAvailable) {
    return (
      <button className="menu-action menu-action--sold-out" type="button" disabled>
        <BadgeX aria-hidden="true" size={17} />
        <span>{teks.pages.menu.soldOut}</span>
      </button>
    )
  }

  if (product.hasOptionGroups) {
    return (
      <div className="menu-option-action">
        <button
          className="menu-action menu-action--choose"
          type="button"
          disabled
          aria-describedby={optionsHintId}
        >
          {teks.pages.menu.chooseOptions}
        </button>
        <span className="menu-option-action__hint" id={optionsHintId}>
          {teks.pages.menu.optionsUnavailable}
        </span>
      </div>
    )
  }

  if (quantity > 0) {
    return (
      <div
        className="menu-stepper"
        aria-label={teks.pages.menu.productQuantity(product.name)}
      >
        <button
          className="menu-stepper__button"
          type="button"
          aria-label={teks.pages.menu.removeProduct(product.name)}
          onClick={onRemove}
          disabled={!cartReady}
        >
          <Minus aria-hidden="true" size={18} />
        </button>
        <span className="menu-stepper__quantity" aria-live="polite">
          {quantity}
        </span>
        <button
          className="menu-stepper__button"
          type="button"
          aria-label={teks.pages.menu.addProduct(product.name)}
          onClick={onAdd}
          disabled={!cartReady}
        >
          <Plus aria-hidden="true" size={18} />
        </button>
      </div>
    )
  }

  return (
    <button
      className={`menu-action ${compact ? 'menu-action--round' : 'menu-action--add'}`}
      type="button"
      aria-label={teks.pages.menu.addProduct(product.name)}
      onClick={onAdd}
      disabled={!cartReady}
    >
      <Plus aria-hidden="true" size={18} />
      {!compact ? <span>{teks.pages.menu.addItem}</span> : null}
    </button>
  )
}

function ProductCard({
  product,
  quantity,
  variant,
  onAdd,
  onRemove,
  cartReady,
}: {
  product: MenuProduct
  quantity: number
  variant: 'top' | 'list'
  onAdd: () => void
  onRemove: () => void
  cartReady: boolean
}) {
  const imageUrl = getMenuImageUrl(product.imagePath)
  const imageAlt = teks.pages.menu.productImageAlt(product.name)
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)

  return (
    <article
      className={`menu-product-card menu-product-card--${variant}`}
      aria-label={product.name}
      role="listitem"
    >
      <div className="menu-product-card__image">
        {imageUrl && failedImageUrl !== imageUrl ? (
          <img
            src={imageUrl}
            alt={imageAlt}
            loading="lazy"
            onError={() => setFailedImageUrl(imageUrl)}
          />
        ) : (
          <span aria-hidden="true" className="menu-product-card__initial">
            {Array.from(product.name.trim())[0]?.toLocaleUpperCase('id-ID') ?? '?'}
          </span>
        )}
        {!product.isAvailable ? (
          <span className="menu-sold-out">
            <BadgeX aria-hidden="true" size={15} />
            {teks.pages.menu.soldOut}
          </span>
        ) : null}
      </div>
      <div className="menu-product-card__body">
        <h3>{product.name}</h3>
        {variant === 'top' ? (
          <p className="menu-product-card__category">{product.categoryName}</p>
        ) : (
          <p className="menu-product-card__description">
            {product.description || product.categoryName}
          </p>
        )}
        <div className="menu-product-card__bottom">
          <strong>{formatRupiah(product.priceRupiah)}</strong>
          <ProductAction
            product={product}
            quantity={quantity}
            onAdd={onAdd}
            onRemove={onRemove}
            compact={variant === 'top'}
            cartReady={cartReady}
          />
        </div>
      </div>
    </article>
  )
}

function MenuSection({
  title,
  products,
  layout,
  quantityForProduct,
  onAdd,
  onRemove,
  cartReady,
}: {
  title: string
  products: MenuProduct[]
  layout: 'horizontal' | 'vertical'
  quantityForProduct: (productId: string) => number
  onAdd: (product: MenuProduct) => void
  onRemove: (productId: string) => void
  cartReady: boolean
}) {
  const headingId = useId()
  if (products.length === 0) return null

  return (
    <section
      className={`menu-section menu-section--${layout}`}
      aria-labelledby={headingId}
    >
      <h2 id={headingId}>{title}</h2>
      <div
        className={`menu-section__items menu-section__items--${layout}`}
        role="list"
        aria-label={title}
      >
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            quantity={quantityForProduct(product.id)}
            variant={layout === 'horizontal' ? 'top' : 'list'}
            onAdd={() => onAdd(product)}
            onRemove={() => onRemove(product.id)}
            cartReady={cartReady}
          />
        ))}
      </div>
    </section>
  )
}

function SessionEditor({
  open,
  session,
  onClose,
  onSaved,
}: {
  open: boolean
  session: CustomerSession
  onClose: () => void
  onSaved: (session: CustomerSession) => void
}) {
  const [name, setName] = useState(session.name)
  const [tableId, setTableId] = useState(session.tableId)
  const [tables, setTables] = useState<ActiveTable[]>([])
  const [loadingTables, setLoadingTables] = useState(false)
  const [tableLoadError, setTableLoadError] = useState(false)
  const [tableError, setTableError] = useState<string>()
  const [nameError, setNameError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [submitting, setSubmitting] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    if (!open) return

    let active = true
    void Promise.resolve()
      .then(() => {
        if (active) {
          setLoadingTables(true)
          setTableLoadError(false)
        }
        return getActiveTables()
      })
      .then((activeTables) => {
        if (active) setTables(activeTables)
      })
      .catch(() => {
        if (active) setTableLoadError(true)
      })
      .finally(() => {
        if (active) setLoadingTables(false)
      })

    return () => {
      active = false
    }
  }, [open, retryCount, session.name, session.tableId])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNameError(undefined)
    setTableError(undefined)
    setFormError(undefined)

    const normalizedName = normalizeCustomerName(name)
    const nextNameError = !normalizedName
      ? teks.pages.menu.nameRequired
      : customerNameLength(normalizedName) > CUSTOMER_NAME_MAX_LENGTH
        ? teks.pages.menu.nameTooLong
        : undefined
    const nextTableError = tableId ? undefined : teks.pages.menu.tableRequired

    setNameError(nextNameError)
    setTableError(nextTableError)
    if (nextNameError || nextTableError) return

    setSubmitting(true)
    try {
      const activeTables = await getActiveTables()
      setTables(activeTables)
      const selectedTable = activeTables.find((table) => table.id === tableId)
      if (!selectedTable) {
        setTableId('')
        setTableError(teks.pages.menu.savedTableUnavailable)
        return
      }

      const updatedSession = {
        name: normalizedName,
        tableId: selectedTable.id,
        tableLabel: selectedTable.label,
      }
      saveCustomerSession(updatedSession)
      onSaved(updatedSession)
    } catch {
      setFormError(teks.pages.menu.sessionSaveError)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <BottomSheet open={open} title={teks.pages.menu.editSessionTitle} onClose={onClose}>
      <p className="menu-session-editor__description">
        {teks.pages.menu.editSessionDescription}
      </p>
      {tableLoadError ? (
        <ErrorState
          title={teks.pages.menu.tablesLoadErrorTitle}
          description={teks.pages.menu.tablesLoadErrorDescription}
          onRetry={() => setRetryCount((count) => count + 1)}
        />
      ) : (
        <form className="menu-session-editor__form" noValidate onSubmit={handleSubmit}>
          <Field
            label={teks.pages.menu.nameLabel}
            name="customerName"
            autoComplete="nickname"
            maxLength={80}
            value={name}
            error={nameError}
            required
            onChange={(event) => {
              setName(event.currentTarget.value)
              setNameError(undefined)
            }}
          />
          <div className="ui-field">
            <label className="ui-field__label" htmlFor="menu-table-select">
              {teks.pages.menu.tableLabel}
            </label>
            <select
              id="menu-table-select"
              name="tableId"
              value={tableId}
              disabled={loadingTables}
              aria-invalid={tableError ? true : undefined}
              aria-describedby={tableError ? 'menu-table-error' : undefined}
              onChange={(event) => {
                setTableId(event.currentTarget.value)
                setTableError(undefined)
              }}
            >
              <option value="" disabled>
                {loadingTables
                  ? teks.pages.menu.loadingTitle
                  : teks.pages.menu.tableLabel}
              </option>
              {tables.map((table) => (
                <option key={table.id} value={table.id}>
                  {table.label}
                </option>
              ))}
            </select>
            {tableError ? (
              <p className="ui-field__error" id="menu-table-error">
                {tableError}
              </p>
            ) : null}
          </div>
          {formError ? (
            <p className="menu-session-editor__error" role="alert">
              {formError}
            </p>
          ) : null}
          <Button type="submit" loading={submitting || loadingTables}>
            {teks.pages.menu.saveSession}
          </Button>
        </form>
      )}
    </BottomSheet>
  )
}

export function MenuPage() {
  const catalog = useMenuCatalog()
  const products = catalog.status === 'ready' ? catalog.products : []
  const cart = useCartStore(products, catalog.status === 'ready')
  const [session, setSession] = useState<CustomerSession | null>(() =>
    getCustomerSession(),
  )
  const [activeOrderToken] = useState(() => getActiveOrderToken())
  const [sessionEditorOpen, setSessionEditorOpen] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  const [searchValue, setSearchValue] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')

  useEffect(() => {
    const timeout = window.setTimeout(
      () => setDebouncedSearch(searchValue.trim().toLocaleLowerCase('id-ID')),
      180,
    )
    return () => window.clearTimeout(timeout)
  }, [searchValue])

  const cafeDisplayName = catalog.status === 'ready' ? catalog.cafe.displayName : ''

  useEffect(() => {
    const title =
      catalog.status === 'ready'
        ? `${cafeDisplayName} | ${teks.pages.menu.title}`
        : teks.pages.menu.title
    document.title = title
  }, [cafeDisplayName, catalog.status])

  const filteredProducts = useMemo(() => {
    if (catalog.status !== 'ready') return []
    return catalog.products.filter((product) => {
      const matchesCategory =
        !selectedCategoryId || product.categoryId === selectedCategoryId
      const searchableText = [
        product.name,
        product.description ?? '',
        product.categoryName,
      ]
        .join(' ')
        .toLocaleLowerCase('id-ID')
      return matchesCategory && searchableText.includes(debouncedSearch)
    })
  }, [catalog, debouncedSearch, selectedCategoryId])

  const isFiltering = Boolean(debouncedSearch || selectedCategoryId)
  const topProducts = filteredProducts.filter((product) => product.isTop)
  const recommendedProducts = filteredProducts.filter(
    (product) => product.isRecommended,
  )
  const otherProducts = filteredProducts.filter(
    (product) => !product.isTop && !product.isRecommended,
  )

  function clearFilters() {
    setSearchValue('')
    setDebouncedSearch('')
    setSelectedCategoryId('')
  }

  function saveSession(updatedSession: CustomerSession) {
    setSession(updatedSession)
    setSessionEditorOpen(false)
  }

  return (
    <main className="menu-page">
      {catalog.status !== 'ready' ? (
        <h1 className="sr-only" id="menu-title">
          {teks.pages.menu.heading}
        </h1>
      ) : null}
      {catalog.status === 'ready' ? (
        <>
          <header className="menu-header">
            <div className="menu-header__top">
              <Link
                className="menu-header__back"
                to="/"
                aria-label={teks.pages.menu.back}
              >
                <ArrowLeft aria-hidden="true" size={19} />
                <span>{teks.pages.menu.back}</span>
              </Link>
              <div className="menu-header__brand">
                {catalog.cafe.logoUrl && !logoFailed ? (
                  <img
                    src={catalog.cafe.logoUrl}
                    alt={catalog.cafe.displayName}
                    onError={() => setLogoFailed(true)}
                  />
                ) : (
                  <span>{catalog.cafe.displayName}</span>
                )}
              </div>
              {activeOrderToken ? (
                <Link
                  className="menu-header__order-link"
                  to={`/status/${activeOrderToken}`}
                >
                  {teks.pages.menu.activeOrder}
                </Link>
              ) : null}
            </div>
            {session ? (
              <div className="menu-header__session">
                <p>
                  <strong>{session.name}</strong>
                  <span>{session.tableLabel}</span>
                </p>
                <button
                  className="menu-header__edit"
                  type="button"
                  onClick={() => setSessionEditorOpen(true)}
                >
                  <PencilLine aria-hidden="true" size={16} />
                  <span>{teks.pages.menu.sessionEdit}</span>
                </button>
              </div>
            ) : null}
          </header>

          <section className="menu-search" aria-label={teks.pages.menu.heading}>
            <h1 id="menu-title">{teks.pages.menu.heading}</h1>
            <label className="menu-search__field">
              <Search aria-hidden="true" size={19} />
              <span className="sr-only">{teks.pages.menu.searchLabel}</span>
              <input
                type="search"
                value={searchValue}
                placeholder={teks.pages.menu.searchPlaceholder}
                onChange={(event) => setSearchValue(event.currentTarget.value)}
              />
            </label>
          </section>

          <nav className="menu-categories" aria-label={teks.pages.menu.categoryLabel}>
            <button
              type="button"
              className={`menu-category-chip ${selectedCategoryId === '' ? 'is-selected' : ''}`}
              aria-pressed={selectedCategoryId === ''}
              onClick={() => setSelectedCategoryId('')}
            >
              {teks.pages.menu.allCategories}
            </button>
            {catalog.categories.map((category) => (
              <button
                key={category.id}
                type="button"
                className={`menu-category-chip ${selectedCategoryId === category.id ? 'is-selected' : ''}`}
                aria-pressed={selectedCategoryId === category.id}
                onClick={() =>
                  setSelectedCategoryId((current) =>
                    current === category.id ? '' : category.id,
                  )
                }
              >
                {category.name}
              </button>
            ))}
          </nav>

          {cart.error ? (
            <section className="menu-cart-error" role="alert">
              <h2>{teks.pages.menu.cartStorageErrorTitle}</h2>
              <p>{teks.pages.menu.cartStorageErrorDescription}</p>
              <Button variant="secondary" onClick={cart.reset}>
                {teks.pages.menu.resetCart}
              </Button>
            </section>
          ) : null}

          {catalog.products.length === 0 ? (
            <EmptyState
              title={teks.pages.menu.noMenuTitle}
              description={teks.pages.menu.noMenuDescription}
              action={
                <Button variant="secondary" onClick={catalog.retry}>
                  {teks.ui.retry}
                </Button>
              }
            />
          ) : isFiltering ? (
            filteredProducts.length > 0 ? (
              <MenuSection
                title={teks.pages.menu.searchResults}
                products={filteredProducts}
                layout="vertical"
                quantityForProduct={cart.quantityForProduct}
                onAdd={cart.add}
                onRemove={cart.removeOne}
                cartReady={cart.initialized && !cart.error}
              />
            ) : (
              <EmptyState
                title={teks.pages.menu.noResultsTitle}
                description={teks.pages.menu.noResultsDescription}
                action={
                  <Button variant="secondary" onClick={clearFilters}>
                    {teks.pages.menu.clearFilters}
                  </Button>
                }
              />
            )
          ) : (
            <div className="menu-sections">
              <MenuSection
                title={teks.pages.menu.topTitle}
                products={topProducts}
                layout="horizontal"
                quantityForProduct={cart.quantityForProduct}
                onAdd={cart.add}
                onRemove={cart.removeOne}
                cartReady={cart.initialized && !cart.error}
              />
              <MenuSection
                title={teks.pages.menu.recommendedTitle}
                products={recommendedProducts}
                layout="vertical"
                quantityForProduct={cart.quantityForProduct}
                onAdd={cart.add}
                onRemove={cart.removeOne}
                cartReady={cart.initialized && !cart.error}
              />
              <MenuSection
                title={teks.pages.menu.otherTitle}
                products={otherProducts}
                layout="vertical"
                quantityForProduct={cart.quantityForProduct}
                onAdd={cart.add}
                onRemove={cart.removeOne}
                cartReady={cart.initialized && !cart.error}
              />
            </div>
          )}

          {catalog.cafe.googleMapsUrl ? (
            <footer className="menu-footer">
              <a href={catalog.cafe.googleMapsUrl} target="_blank" rel="noreferrer">
                {teks.pages.menu.mapsReview}
              </a>
            </footer>
          ) : null}

          {cart.initialized && !cart.error && cart.itemCount > 0 ? (
            <aside className="menu-cart-bar" aria-label={teks.pages.menu.viewCart}>
              <div className="menu-cart-bar__summary">
                <span>
                  <ShoppingBag aria-hidden="true" size={17} />
                  {cart.itemCount} {teks.pages.menu.cartCount}
                </span>
                <strong>{formatRupiah(cart.subtotalRupiah)}</strong>
                <small>{teks.pages.menu.cartSubtotal}</small>
              </div>
              <Link className="menu-cart-bar__link" to="/keranjang">
                {teks.pages.menu.viewCart}
              </Link>
            </aside>
          ) : null}

          {session && sessionEditorOpen ? (
            <SessionEditor
              open
              session={session}
              onClose={() => setSessionEditorOpen(false)}
              onSaved={saveSession}
            />
          ) : null}
        </>
      ) : catalog.status === 'loading' ? (
        <MenuSkeleton />
      ) : catalog.status === 'error' ? (
        <ErrorState
          title={teks.pages.menu.loadErrorTitle}
          description={teks.pages.menu.loadErrorDescription}
          onRetry={catalog.retry}
        />
      ) : (
        <EmptyState
          title={teks.pages.menu.missingCafeTitle}
          description={teks.pages.menu.missingCafeDescription}
          action={
            <Button variant="secondary" onClick={catalog.retry}>
              {teks.ui.retry}
            </Button>
          }
        />
      )}
    </main>
  )
}
