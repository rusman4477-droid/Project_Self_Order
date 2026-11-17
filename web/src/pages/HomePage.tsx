import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Spinner,
  Toast,
} from '../components'
import {
  getActiveTables,
  getPublicCafeInfo,
  validateTableCode,
} from '../services/customerData'
import type { ActiveTable, CafeInfo } from '../services/customerData'
import { teks } from '../teks/id'
import {
  CUSTOMER_NAME_MAX_LENGTH,
  customerNameLength,
  getCustomerSession,
  normalizeCustomerName,
  saveCustomerSession,
} from '../utils/customerSession'
import './HomePage.css'

type CafeLoadState = 'loading' | 'ready' | 'missing' | 'error'
type TableLoadState = 'loading' | 'ready' | 'error'
type CodeState = 'none' | 'checking' | 'valid' | 'invalid' | 'error'
type TableSource = 'manual' | 'qr'

function getLocationNotice(state: unknown): string | null {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null

  const notice = (state as Record<string, unknown>).notice
  return typeof notice === 'string' ? notice : null
}

function getSavedSession(): {
  session: ReturnType<typeof getCustomerSession>
  storageUnavailable: boolean
} {
  try {
    return { session: getCustomerSession(), storageUnavailable: false }
  } catch {
    return { session: null, storageUnavailable: true }
  }
}

export function HomePage() {
  const { kode } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const tableSelectRef = useRef<HTMLSelectElement>(null)
  const [savedSession] = useState(getSavedSession)
  const [cafe, setCafe] = useState<CafeInfo | null>(null)
  const [cafeState, setCafeState] = useState<CafeLoadState>('loading')
  const [tables, setTables] = useState<ActiveTable[]>([])
  const [tableState, setTableState] = useState<TableLoadState>('loading')
  const [codeState, setCodeState] = useState<CodeState>(kode ? 'checking' : 'none')
  const [tableSource, setTableSource] = useState<TableSource>('manual')
  const [selectedTable, setSelectedTable] = useState<ActiveTable | null>(null)
  const [name, setName] = useState(savedSession.session?.name ?? '')
  const [nameError, setNameError] = useState<string | undefined>()
  const [tableError, setTableError] = useState<string | undefined>()
  const [savedTableUnavailable, setSavedTableUnavailable] = useState(false)
  const [notice, setNotice] = useState(
    () =>
      getLocationNotice(location.state) ??
      (savedSession.storageUnavailable ? teks.session.storageUnavailable : null),
  )
  const [logoFailed, setLogoFailed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    document.title = cafe
      ? `${cafe.displayName} | ${teks.pages.start.title}`
      : `${teks.pages.start.title} | MakanKuy`
  }, [cafe])

  useEffect(() => {
    if (tableSource === 'manual' && codeState === 'valid') {
      tableSelectRef.current?.focus()
    }
  }, [codeState, tableSource])

  useEffect(() => {
    let active = true

    void getPublicCafeInfo()
      .then((result) => {
        if (!active) return
        setCafe(result)
        setCafeState(result ? 'ready' : 'missing')
        setLogoFailed(false)
      })
      .catch(() => {
        if (active) setCafeState('error')
      })

    void getActiveTables()
      .then((result) => {
        if (!active) return
        setTables(result)
        setTableState('ready')

        if (!kode && savedSession.session) {
          const restoredTable =
            result.find((table) => table.id === savedSession.session?.tableId) ?? null
          setSelectedTable(restoredTable)
          setSavedTableUnavailable(!restoredTable)
        }
      })
      .catch(() => {
        if (active) setTableState('error')
      })

    if (kode) {
      void validateTableCode(kode)
        .then((result) => {
          if (!active) return
          if (result) {
            setSelectedTable(result)
            setTableSource('qr')
            setCodeState('valid')
          } else {
            setSelectedTable(null)
            setTableSource('manual')
            setCodeState('invalid')
          }
        })
        .catch(() => {
          if (!active) return
          setSelectedTable(null)
          setTableSource('manual')
          setCodeState('error')
        })
    }

    return () => {
      active = false
    }
  }, [kode, loadAttempt, savedSession.session])

  function retryLoading() {
    setCafe(null)
    setCafeState('loading')
    setTableState('loading')
    if (kode) setCodeState('checking')
    setLoadAttempt((attempt) => attempt + 1)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice(null)
    setNameError(undefined)
    setTableError(undefined)

    const trimmedName = normalizeCustomerName(name)
    const nextNameError = !trimmedName
      ? teks.pages.start.nameRequired
      : customerNameLength(trimmedName) > CUSTOMER_NAME_MAX_LENGTH
        ? teks.pages.start.nameTooLong
        : undefined
    const nextTableError = selectedTable ? undefined : teks.pages.start.tableRequired

    setNameError(nextNameError)
    setTableError(nextTableError)
    if (nextNameError || nextTableError || !selectedTable) return

    setSubmitting(true)
    let validatedTable: ActiveTable | null = null

    if (kode && tableSource === 'qr') {
      try {
        const currentQrTable = await validateTableCode(kode)
        if (currentQrTable?.id === selectedTable.id) {
          validatedTable = currentQrTable
        } else {
          setSelectedTable(null)
          setTableSource('manual')
          setCodeState('invalid')
          setTableError(teks.pages.start.tableRequired)
        }
      } catch {
        setSelectedTable(null)
        setTableSource('manual')
        setCodeState('error')
        setSubmitting(false)
        return
      }
    } else {
      try {
        const activeTables = await getActiveTables()
        setTables(activeTables)
        validatedTable =
          activeTables.find((table) => table.id === selectedTable.id) ?? null
        if (!validatedTable) {
          setSelectedTable(null)
          setTableError(teks.pages.start.savedTableUnavailable)
        }
      } catch {
        setTableState('error')
        setSubmitting(false)
        return
      }
    }

    if (!validatedTable) {
      setSubmitting(false)
      return
    }

    try {
      saveCustomerSession({
        name: trimmedName,
        tableId: validatedTable.id,
        tableLabel: validatedTable.label,
      })
    } catch {
      setNotice(teks.pages.start.sessionSaveError)
      setSubmitting(false)
      return
    }

    navigate('/menu')
  }

  const cafeReady = cafeState === 'ready' && cafe !== null
  const tablesReady = tableState === 'ready' && tables.length > 0
  const canShowForm = cafeReady && tablesReady && (!kode || codeState !== 'checking')
  const codeMessage =
    codeState === 'invalid'
      ? teks.pages.start.invalidTableCode
      : codeState === 'error'
        ? teks.pages.start.tableCodeCheckFailed
        : null

  return (
    <main className="home-page" aria-labelledby="home-title">
      <div className="home-content">
        <div className="home-brand">
          {cafeReady && cafe.logoUrl && !logoFailed ? (
            <img
              className="home-brand__logo"
              src={cafe.logoUrl}
              alt={cafe.displayName}
              onError={() => setLogoFailed(true)}
            />
          ) : cafeReady ? (
            <span className="home-brand__name">{cafe.displayName}</span>
          ) : null}
        </div>

        <header className="home-heading">
          <h1 id="home-title">{teks.pages.start.heading}</h1>
          <p>{teks.pages.start.description}</p>
        </header>

        {notice ? <Toast message={notice} tone="neutral" /> : null}

        {cafeState === 'loading' ? (
          <div className="home-state" aria-live="polite">
            <Spinner label={teks.pages.start.loadingCafe} />
          </div>
        ) : null}

        {cafeState === 'error' ? (
          <ErrorState
            title={teks.pages.start.cafeLoadErrorTitle}
            description={teks.pages.start.cafeLoadErrorDescription}
            onRetry={retryLoading}
          />
        ) : null}

        {cafeState === 'missing' ? (
          <EmptyState
            title={teks.pages.start.cafeMissingTitle}
            description={teks.pages.start.cafeMissingDescription}
            action={
              <Button variant="secondary" onClick={retryLoading}>
                {teks.ui.retry}
              </Button>
            }
          />
        ) : null}

        {cafeReady && tableState === 'loading' ? (
          <div className="home-state" aria-live="polite">
            <Spinner label={teks.pages.start.loadingTables} />
          </div>
        ) : null}

        {cafeReady && tableState === 'error' ? (
          <ErrorState
            title={teks.pages.start.tablesLoadErrorTitle}
            description={teks.pages.start.tablesLoadErrorDescription}
            onRetry={retryLoading}
          />
        ) : null}

        {cafeReady && tableState === 'ready' && tables.length === 0 ? (
          <EmptyState
            title={teks.pages.start.noTablesTitle}
            description={teks.pages.start.noTablesDescription}
            action={
              <Button variant="secondary" onClick={retryLoading}>
                {teks.ui.retry}
              </Button>
            }
          />
        ) : null}

        {cafeReady && kode && codeState === 'checking' ? (
          <div className="home-state" aria-live="polite">
            <Spinner label={teks.pages.start.validatingCode} />
          </div>
        ) : null}

        {canShowForm ? (
          <Card as="section" className="home-form-card" aria-label="Sesi pesanan">
            <form noValidate onSubmit={handleSubmit}>
              <Field
                label={teks.pages.start.nameLabel}
                name="customerName"
                autoComplete="nickname"
                maxLength={80}
                value={name}
                onChange={(event) => {
                  setName(event.currentTarget.value)
                  if (nameError) setNameError(undefined)
                }}
                helpText={teks.pages.start.nameHelp}
                error={nameError}
                required
              />

              {savedTableUnavailable ? (
                <p className="home-inline-notice" role="status">
                  {teks.pages.start.savedTableUnavailable}
                </p>
              ) : null}

              {codeMessage ? (
                <p className="home-code-message" role="alert">
                  {codeMessage}
                </p>
              ) : null}

              {kode && codeState === 'checking' ? (
                <p className="home-code-message" role="status">
                  {teks.pages.start.validatingCode}
                </p>
              ) : null}

              <fieldset className="home-table-fieldset">
                <legend>{teks.pages.start.tableLegend}</legend>
                {tableSource === 'qr' && selectedTable ? (
                  <div className="home-table-confirmation">
                    <p className="home-table-label">{selectedTable.label}</p>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setTableSource('manual')}
                    >
                      {teks.pages.start.tableChange}
                    </Button>
                  </div>
                ) : (
                  <div className="home-table-picker">
                    <label htmlFor="table-select">{teks.pages.start.tableLabel}</label>
                    <select
                      id="table-select"
                      name="tableId"
                      required
                      ref={tableSelectRef}
                      value={selectedTable?.id ?? ''}
                      aria-invalid={tableError ? true : undefined}
                      aria-describedby={tableError ? 'table-select-error' : undefined}
                      onChange={(event) => {
                        const table =
                          tables.find(
                            (item) => item.id === event.currentTarget.value,
                          ) ?? null
                        setSelectedTable(table)
                        setTableError(undefined)
                        setSavedTableUnavailable(false)
                      }}
                    >
                      <option value="" disabled>
                        {teks.pages.start.tablePlaceholder}
                      </option>
                      {tables.map((table) => (
                        <option key={table.id} value={table.id}>
                          {table.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {tableError ? (
                  <p className="ui-field__error" id="table-select-error">
                    {tableError}
                  </p>
                ) : null}
              </fieldset>

              <Button type="submit" loading={submitting} className="home-submit">
                {teks.pages.start.submit}
              </Button>
            </form>
          </Card>
        ) : null}
      </div>
    </main>
  )
}
