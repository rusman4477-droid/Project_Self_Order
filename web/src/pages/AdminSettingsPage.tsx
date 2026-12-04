import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import QRCode from 'qrcode'
import { Button, EmptyState, ErrorState, Spinner } from '../components'
import {
  addAdminDiningTable,
  createPublicTableUrl,
  getAdminCafeSettings,
  getAdminDiningTables,
  getGoogleMapsUrlError,
  regenerateAdminDiningTableCode,
  removeCafeLogo,
  saveAdminCafeSettings,
  setAdminDiningTableActive,
  uploadCafeLogo,
  validateCafeSettingsInput,
} from '../services/adminSettingsData'
import type {
  AdminCafeSettings,
  AdminCafeSettingsInput,
  AdminDiningTable,
} from '../services/adminSettingsData'
import {
  createAdminStaffAccount,
  deactivateAdminStaffAccount,
  getAdminStaffAccounts,
  resetAdminStaffPassword,
  StaffManagementError,
} from '../services/adminStaffData'
import type { AdminStaffAccount } from '../services/adminStaffData'
import { useAdminAuth } from '../services/useAdminAuth'
import { teks } from '../teks/id'
import { getMenuPhotoError } from '../utils/menuPhoto'
import './AdminSettingsPage.css'

const settingsText = teks.pages.adminSettings
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const minimumPasswordLength = 12

type SettingsLoad = {
  cafe: AdminCafeSettings | null
  tables: AdminDiningTable[]
  staff: AdminStaffAccount[]
}

type QrState =
  | { status: 'loading' }
  | { status: 'ready'; dataUrl: string; url: string }
  | { status: 'error' }

type PrintRow = {
  id: string
  label: string
  dataUrl: string | null
  isActive: boolean
}

function formValues(cafe: AdminCafeSettings): AdminCafeSettingsInput {
  return {
    displayName: cafe.displayName,
    address: cafe.address ?? '',
    contact: cafe.contact ?? '',
    googleMapsUrl: cafe.googleMapsUrl ?? '',
    taxPercent: (cafe.taxBasisPoints / 100).toFixed(2),
    serviceFeePercent: (cafe.serviceFeeBasisPoints / 100).toFixed(2),
    paymentTimeoutMinutes: String(cafe.paymentTimeoutMinutes),
    qrisEnabled: cafe.qrisEnabled,
    cashEnabled: cafe.cashEnabled,
    fulfillmentMode: cafe.fulfillmentMode,
  }
}

function staffActionMessage(error: unknown, fallback: string): string {
  if (!(error instanceof StaffManagementError)) return fallback
  if (error.code === 'ACCOUNT_ALREADY_EXISTS') return settingsText.staff.emailExists
  if (
    error.code === 'STAFF_NOT_FOUND' ||
    error.code === 'STAFF_ALREADY_INACTIVE' ||
    error.code === 'STAFF_INACTIVE'
  ) {
    return settingsText.staff.accountMissing
  }
  if (error.code === 'INVALID_REQUEST') return settingsText.staff.invalidForm
  return fallback
}

function tableFileName(label: string): string {
  const slug = label
    .toLocaleLowerCase('id-ID')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `QR-${slug || 'meja'}.png`
}

export function AdminSettingsPage() {
  const { role } = useAdminAuth()
  const [data, setData] = useState<SettingsLoad | null>(null)
  const [form, setForm] = useState<AdminCafeSettingsInput | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [savingCafe, setSavingCafe] = useState(false)
  const [cafeError, setCafeError] = useState('')
  const [cafeNotice, setCafeNotice] = useState('')
  const [selectedLogo, setSelectedLogo] = useState<File | null>(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [logoError, setLogoError] = useState('')
  const [tableLabel, setTableLabel] = useState('')
  const [addingTable, setAddingTable] = useState(false)
  const [tableError, setTableError] = useState('')
  const [tableNotice, setTableNotice] = useState('')
  const [busyTableId, setBusyTableId] = useState<string | null>(null)
  const [qrTableId, setQrTableId] = useState<string | null>(null)
  const [qrStates, setQrStates] = useState<Record<string, QrState>>({})
  const [printing, setPrinting] = useState(false)
  const [printRows, setPrintRows] = useState<PrintRow[] | null>(null)
  const [printError, setPrintError] = useState('')
  const [staffEmail, setStaffEmail] = useState('')
  const [staffPassword, setStaffPassword] = useState('')
  const [staffPasswordConfirmation, setStaffPasswordConfirmation] = useState('')
  const [staffBusy, setStaffBusy] = useState<string | null>(null)
  const [staffError, setStaffError] = useState('')
  const [staffNotice, setStaffNotice] = useState('')
  const [resetUserId, setResetUserId] = useState<string | null>(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetPasswordConfirmation, setResetPasswordConfirmation] = useState('')

  useEffect(() => {
    document.title = `${settingsText.title} | Makan Kuy`
  }, [])

  useEffect(() => {
    if (role !== 'admin') return
    let active = true

    Promise.all([
      getAdminCafeSettings(),
      getAdminDiningTables(),
      getAdminStaffAccounts(),
    ])
      .then(([cafe, tables, staff]) => {
        if (!active) return
        setData({ cafe, tables, staff })
        setForm(cafe ? formValues(cafe) : null)
        setLoadError(false)
      })
      .catch((error: unknown) => {
        console.error('Admin settings could not be loaded.', error)
        if (active) setLoadError(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [role, reloadKey])

  useEffect(() => {
    if (!printRows) return
    const afterPrint = () => setPrintRows(null)
    const frame = window.requestAnimationFrame(() => window.print())
    window.addEventListener('afterprint', afterPrint)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('afterprint', afterPrint)
    }
  }, [printRows])

  const retryLoad = useCallback(() => {
    setLoading(true)
    setLoadError(false)
    setReloadKey((key) => key + 1)
  }, [])

  if (role !== 'admin') {
    return (
      <main className="page-shell" aria-labelledby="admin-access-title">
        <h1 id="admin-access-title">{teks.admin.accessDeniedTitle}</h1>
        <p>{teks.admin.accessDeniedDescription}</p>
      </main>
    )
  }

  async function handleSaveCafe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data?.cafe || !form || savingCafe) return

    const validationError = validateCafeSettingsInput(form)
    if (validationError) {
      setCafeError(validationError)
      setCafeNotice('')
      return
    }
    if (selectedLogo) {
      const fileError = getMenuPhotoError(selectedLogo)
      if (fileError) {
        setLogoError(settingsText.cafe.invalidImage)
        return
      }
    }
    if (
      data.cafe.logoUrl &&
      (selectedLogo || removeLogo) &&
      !window.confirm(settingsText.cafe.confirmLogoChange)
    ) {
      return
    }

    setSavingCafe(true)
    setCafeError('')
    setCafeNotice('')
    setLogoError('')
    const previousLogoUrl = data.cafe.logoUrl
    let uploadedLogoUrl: string | null = null
    let logoUploadFailed = false
    const nextLogoUrl = removeLogo ? null : previousLogoUrl
    try {
      if (selectedLogo) {
        try {
          uploadedLogoUrl = await uploadCafeLogo(selectedLogo)
        } catch (error) {
          logoUploadFailed = true
          throw error
        }
      }
      const savedLogoUrl = removeLogo ? null : (uploadedLogoUrl ?? nextLogoUrl)
      await saveAdminCafeSettings(form, savedLogoUrl)

      const savedCafe: AdminCafeSettings = {
        ...data.cafe,
        displayName: form.displayName.trim(),
        logoUrl: savedLogoUrl,
        address: form.address.trim() || null,
        contact: form.contact.trim() || null,
        googleMapsUrl: form.googleMapsUrl.trim() || null,
        taxBasisPoints: Math.round(Number(form.taxPercent) * 100),
        serviceFeeBasisPoints: Math.round(Number(form.serviceFeePercent) * 100),
        paymentTimeoutMinutes: Number(form.paymentTimeoutMinutes),
        qrisEnabled: form.qrisEnabled,
        cashEnabled: form.cashEnabled,
        fulfillmentMode: form.fulfillmentMode,
      }
      setData((current) => (current ? { ...current, cafe: savedCafe } : current))
      setSelectedLogo(null)
      setRemoveLogo(false)

      if (previousLogoUrl && previousLogoUrl !== savedLogoUrl) {
        try {
          await removeCafeLogo(previousLogoUrl)
        } catch (error) {
          console.error('Previous cafe logo could not be removed.', error)
          setCafeNotice(settingsText.cafe.cleanupWarning)
          return
        }
      }
      setCafeNotice(settingsText.cafe.saved)
    } catch (error) {
      if (uploadedLogoUrl) {
        try {
          await removeCafeLogo(uploadedLogoUrl)
        } catch (cleanupError) {
          console.error('Uncommitted cafe logo could not be removed.', cleanupError)
        }
      }
      console.error('Cafe settings could not be saved.', error)
      setCafeError(
        logoUploadFailed ? settingsText.cafe.uploadError : settingsText.cafe.saveError,
      )
    } finally {
      setSavingCafe(false)
    }
  }

  function chooseLogo(file: File | undefined) {
    setLogoError('')
    if (!file) {
      setSelectedLogo(null)
      return
    }
    const validationError = getMenuPhotoError(file)
    if (validationError) {
      setSelectedLogo(null)
      setLogoError(settingsText.cafe.invalidImage)
      return
    }
    setSelectedLogo(file)
    setRemoveLogo(false)
  }

  async function handleAddTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data || addingTable) return
    const normalizedLabel = tableLabel.trim()
    if (
      !normalizedLabel ||
      normalizedLabel.length > 50 ||
      data.tables.some(
        (table) =>
          table.label.toLocaleLowerCase('id-ID') ===
          normalizedLabel.toLocaleLowerCase('id-ID'),
      )
    ) {
      setTableError(settingsText.tables.addError)
      setTableNotice('')
      return
    }

    setAddingTable(true)
    setTableError('')
    setTableNotice('')
    try {
      const table = await addAdminDiningTable(normalizedLabel)
      setData((current) =>
        current
          ? {
              ...current,
              tables: [...current.tables, table].sort((a, b) =>
                a.label.localeCompare(b.label, 'id-ID'),
              ),
            }
          : current,
      )
      setTableLabel('')
      setTableNotice(settingsText.tables.added)
    } catch (error) {
      console.error('Dining table could not be created.', error)
      setTableError(settingsText.tables.addError)
    } finally {
      setAddingTable(false)
    }
  }

  async function toggleTable(table: AdminDiningTable) {
    if (!data || busyTableId) return
    if (
      table.isActive &&
      !window.confirm(settingsText.tables.confirmDeactivate(table.label))
    ) {
      return
    }

    setBusyTableId(table.id)
    setTableError('')
    setTableNotice('')
    try {
      await setAdminDiningTableActive(table.id, !table.isActive)
      setData((current) =>
        current
          ? {
              ...current,
              tables: current.tables.map((item) =>
                item.id === table.id ? { ...item, isActive: !table.isActive } : item,
              ),
            }
          : current,
      )
      setTableNotice(
        table.isActive
          ? settingsText.tables.statusDeactivated
          : settingsText.tables.statusActivated,
      )
    } catch (error) {
      console.error('Dining table status could not be changed.', error)
      setTableError(settingsText.tables.tableActionError)
    } finally {
      setBusyTableId(null)
    }
  }

  async function regenerateTableCode(table: AdminDiningTable) {
    if (
      busyTableId ||
      !window.confirm(settingsText.tables.confirmRegenerate(table.label))
    ) {
      return
    }

    setBusyTableId(table.id)
    setTableError('')
    setTableNotice('')
    try {
      const publicCode = await regenerateAdminDiningTableCode(table.id)
      setData((current) =>
        current
          ? {
              ...current,
              tables: current.tables.map((item) =>
                item.id === table.id ? { ...item, publicCode } : item,
              ),
            }
          : current,
      )
      setQrStates((current) => {
        const next = { ...current }
        delete next[table.id]
        return next
      })
      setTableNotice(settingsText.tables.regenerate)
    } catch (error) {
      console.error('Dining table code could not be regenerated.', error)
      setTableError(settingsText.tables.regenerateError)
    } finally {
      setBusyTableId(null)
    }
  }

  async function toggleQr(table: AdminDiningTable) {
    if (qrTableId === table.id) {
      setQrTableId(null)
      return
    }
    setQrTableId(table.id)
    setQrStates((current) => ({ ...current, [table.id]: { status: 'loading' } }))
    try {
      const url = createPublicTableUrl(table.publicCode)
      const dataUrl = await QRCode.toDataURL(url, {
        errorCorrectionLevel: 'H',
        margin: 2,
        width: 320,
      })
      setQrStates((current) => ({
        ...current,
        [table.id]: { status: 'ready', dataUrl, url },
      }))
    } catch (error) {
      console.error('Table QR code could not be generated.', error)
      setQrStates((current) => ({ ...current, [table.id]: { status: 'error' } }))
    }
  }

  async function printAllTables() {
    if (!data || printing || busyTableId || data.tables.length === 0) return
    setPrinting(true)
    setPrintError('')
    try {
      const rows = await Promise.all(
        data.tables.map(async (table) => ({
          id: table.id,
          label: table.label,
          isActive: table.isActive,
          dataUrl: table.isActive
            ? await QRCode.toDataURL(createPublicTableUrl(table.publicCode), {
                errorCorrectionLevel: 'H',
                margin: 1,
                width: 240,
              })
            : null,
        })),
      )
      setPrintRows(rows)
    } catch (error) {
      console.error('Table QR print sheet could not be generated.', error)
      setPrintError(settingsText.tables.printError)
    } finally {
      setPrinting(false)
    }
  }

  async function handleCreateStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data || staffBusy) return
    const normalizedEmail = staffEmail.trim().toLowerCase()
    if (
      !emailPattern.test(normalizedEmail) ||
      normalizedEmail.length > 254 ||
      staffPassword.length < minimumPasswordLength ||
      staffPassword.length > 128 ||
      staffPassword !== staffPasswordConfirmation
    ) {
      setStaffError(settingsText.staff.invalidForm)
      setStaffNotice('')
      return
    }

    setStaffBusy('create')
    setStaffError('')
    setStaffNotice('')
    try {
      const account = await createAdminStaffAccount({
        email: normalizedEmail,
        password: staffPassword,
      })
      setData((current) =>
        current
          ? {
              ...current,
              staff: [...current.staff, account].sort((a, b) =>
                a.email.localeCompare(b.email, 'id-ID'),
              ),
            }
          : current,
      )
      setStaffEmail('')
      setStaffPassword('')
      setStaffPasswordConfirmation('')
      setStaffNotice(settingsText.staff.created)
    } catch (error) {
      console.error('Staff account could not be created.', error)
      setStaffError(staffActionMessage(error, settingsText.staff.createError))
    } finally {
      setStaffBusy(null)
    }
  }

  async function handleResetPassword(
    event: FormEvent<HTMLFormElement>,
    account: AdminStaffAccount,
  ) {
    event.preventDefault()
    if (staffBusy) return
    if (
      resetPassword.length < minimumPasswordLength ||
      resetPassword.length > 128 ||
      resetPassword !== resetPasswordConfirmation
    ) {
      setStaffError(settingsText.staff.invalidPassword)
      setStaffNotice('')
      return
    }
    if (!window.confirm(settingsText.staff.confirmReset(account.email))) return

    setStaffBusy(`reset-${account.userId}`)
    setStaffError('')
    setStaffNotice('')
    try {
      await resetAdminStaffPassword({
        userId: account.userId,
        password: resetPassword,
      })
      setResetUserId(null)
      setResetPassword('')
      setResetPasswordConfirmation('')
      setStaffNotice(settingsText.staff.resetSuccess)
    } catch (error) {
      console.error('Staff password could not be reset.', error)
      setStaffError(staffActionMessage(error, settingsText.staff.resetError))
    } finally {
      setStaffBusy(null)
    }
  }

  async function deactivateStaff(account: AdminStaffAccount) {
    if (
      staffBusy ||
      !window.confirm(settingsText.staff.confirmDeactivate(account.email))
    ) {
      return
    }

    setStaffBusy(`deactivate-${account.userId}`)
    setStaffError('')
    setStaffNotice('')
    try {
      await deactivateAdminStaffAccount(account.userId)
      setData((current) =>
        current
          ? {
              ...current,
              staff: current.staff.map((item) =>
                item.userId === account.userId ? { ...item, isActive: false } : item,
              ),
            }
          : current,
      )
      setStaffNotice(settingsText.staff.deactivateSuccess)
    } catch (error) {
      console.error('Staff account could not be deactivated.', error)
      setStaffError(staffActionMessage(error, settingsText.staff.deactivateError))
    } finally {
      setStaffBusy(null)
    }
  }

  if (loading) {
    return (
      <main className="admin-settings" aria-labelledby="admin-settings-title">
        <h1 id="admin-settings-title">{settingsText.heading}</h1>
        <Spinner label={settingsText.loading} />
      </main>
    )
  }

  if (loadError || !data) {
    return (
      <main className="admin-settings" aria-labelledby="admin-settings-title">
        <h1 id="admin-settings-title">{settingsText.heading}</h1>
        <ErrorState
          title={settingsText.loadErrorTitle}
          description={settingsText.loadErrorDescription}
          onRetry={retryLoad}
          retryLabel={settingsText.retry}
        />
      </main>
    )
  }

  const cafe = data.cafe

  return (
    <main className="admin-settings" aria-labelledby="admin-settings-title">
      <header className="admin-settings__header">
        <h1 id="admin-settings-title">{settingsText.heading}</h1>
        <p>{settingsText.description}</p>
      </header>

      <section
        className="admin-settings__section"
        aria-labelledby="cafe-settings-title"
      >
        <header className="admin-settings__section-heading">
          <h2 id="cafe-settings-title">{settingsText.cafe.heading}</h2>
          <p>{settingsText.cafe.description}</p>
        </header>
        {!cafe || !form ? (
          <EmptyState
            title={settingsText.cafe.missingTitle}
            description={settingsText.cafe.missingDescription}
            action={
              <Button variant="secondary" onClick={retryLoad}>
                {settingsText.retry}
              </Button>
            }
          />
        ) : (
          <form
            className="admin-settings__form"
            noValidate
            onSubmit={(event) => void handleSaveCafe(event)}
          >
            <div className="admin-settings__field-grid">
              <label className="admin-settings__field">
                <span>{settingsText.cafe.displayName}</span>
                <input
                  required
                  maxLength={100}
                  disabled={savingCafe}
                  value={form.displayName}
                  onChange={(event) =>
                    setForm({ ...form, displayName: event.target.value })
                  }
                />
              </label>

              <div className="admin-settings__field admin-settings__logo-field">
                <span>{settingsText.cafe.logo}</span>
                {selectedLogo ? (
                  <p className="admin-settings__hint">
                    {settingsText.cafe.selectedLogo}: {selectedLogo.name}
                  </p>
                ) : !removeLogo && cafe.logoUrl ? (
                  <img
                    className="admin-settings__logo-preview"
                    src={cafe.logoUrl}
                    alt={settingsText.cafe.currentLogo}
                  />
                ) : (
                  <p className="admin-settings__hint">{settingsText.cafe.noLogo}</p>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label={settingsText.cafe.logo}
                  disabled={savingCafe}
                  onChange={(event) => chooseLogo(event.target.files?.[0])}
                />
                <small>{settingsText.cafe.logoHelp}</small>
                {cafe.logoUrl || selectedLogo ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={savingCafe}
                    onClick={() => {
                      if (selectedLogo) {
                        setSelectedLogo(null)
                      } else {
                        setRemoveLogo((current) => !current)
                      }
                      setLogoError('')
                    }}
                  >
                    {selectedLogo
                      ? settingsText.cafe.cancelSelectedLogo
                      : removeLogo
                        ? settingsText.cafe.cancelLogoRemoval
                        : settingsText.cafe.removeLogo}
                  </Button>
                ) : null}
                {logoError ? (
                  <span className="admin-settings__field-error" role="alert">
                    {logoError}
                  </span>
                ) : null}
              </div>

              <label className="admin-settings__field">
                <span>{settingsText.cafe.address}</span>
                <textarea
                  maxLength={250}
                  disabled={savingCafe}
                  value={form.address}
                  placeholder={settingsText.cafe.addressPlaceholder}
                  onChange={(event) =>
                    setForm({ ...form, address: event.target.value })
                  }
                />
              </label>
              <label className="admin-settings__field">
                <span>{settingsText.cafe.contact}</span>
                <input
                  maxLength={100}
                  disabled={savingCafe}
                  value={form.contact}
                  placeholder={settingsText.cafe.contactPlaceholder}
                  onChange={(event) =>
                    setForm({ ...form, contact: event.target.value })
                  }
                />
              </label>
              <label className="admin-settings__field">
                <span>{settingsText.cafe.timezone}</span>
                <input value={settingsText.cafe.timezoneValue} readOnly />
                <small>{settingsText.cafe.timezoneHelp}</small>
              </label>
              <label className="admin-settings__field">
                <span>{settingsText.cafe.orderPrefix}</span>
                <input value={settingsText.cafe.orderPrefixValue} readOnly />
                <small>{settingsText.cafe.orderPrefixHelp}</small>
              </label>
              <label className="admin-settings__field">
                <span>{settingsText.cafe.mapsUrl}</span>
                <input
                  type="url"
                  inputMode="url"
                  maxLength={2048}
                  disabled={savingCafe}
                  value={form.googleMapsUrl}
                  placeholder={settingsText.cafe.mapsPlaceholder}
                  aria-invalid={
                    getGoogleMapsUrlError(form.googleMapsUrl) ? true : undefined
                  }
                  onChange={(event) =>
                    setForm({ ...form, googleMapsUrl: event.target.value })
                  }
                />
                {getGoogleMapsUrlError(form.googleMapsUrl) ? (
                  <small className="admin-settings__field-error">
                    {getGoogleMapsUrlError(form.googleMapsUrl)}
                  </small>
                ) : null}
              </label>
              <label className="admin-settings__field">
                <span>{settingsText.cafe.taxPercent}</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  disabled={savingCafe}
                  value={form.taxPercent}
                  onChange={(event) =>
                    setForm({ ...form, taxPercent: event.target.value })
                  }
                />
              </label>
              <label className="admin-settings__field">
                <span>{settingsText.cafe.serviceFeePercent}</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  disabled={savingCafe}
                  value={form.serviceFeePercent}
                  onChange={(event) =>
                    setForm({ ...form, serviceFeePercent: event.target.value })
                  }
                />
              </label>
              <label className="admin-settings__field">
                <span>{settingsText.cafe.paymentTimeout}</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  disabled={savingCafe}
                  value={form.paymentTimeoutMinutes}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      paymentTimeoutMinutes: event.target.value,
                    })
                  }
                />
              </label>
              <label className="admin-settings__field">
                <span>{settingsText.cafe.fulfillmentMode}</span>
                <select
                  disabled={savingCafe}
                  value={form.fulfillmentMode}
                  onChange={(event) => {
                    if (
                      event.target.value === 'antar' ||
                      event.target.value === 'counter'
                    ) {
                      setForm({
                        ...form,
                        fulfillmentMode: event.target.value,
                      })
                    }
                  }}
                >
                  <option value="antar">{settingsText.cafe.delivery}</option>
                  <option value="counter">{settingsText.cafe.counter}</option>
                </select>
              </label>
            </div>

            <fieldset className="admin-settings__payment-methods">
              <legend>{settingsText.cafe.paymentMethodLegend}</legend>
              <label>
                <input
                  type="checkbox"
                  checked={form.qrisEnabled}
                  disabled={savingCafe}
                  onChange={(event) =>
                    setForm({ ...form, qrisEnabled: event.target.checked })
                  }
                />
                <span>{settingsText.cafe.qris}</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={form.cashEnabled}
                  disabled={savingCafe}
                  onChange={(event) =>
                    setForm({ ...form, cashEnabled: event.target.checked })
                  }
                />
                <span>{settingsText.cafe.cashier}</span>
              </label>
              <small>{settingsText.cafe.paymentHelp}</small>
            </fieldset>

            {cafeError ? (
              <p className="admin-settings__error" role="alert">
                {cafeError || settingsText.cafe.saveError}
              </p>
            ) : null}
            {cafeNotice ? (
              <p className="admin-settings__notice" role="status">
                {cafeNotice}
              </p>
            ) : null}
            <Button type="submit" loading={savingCafe}>
              {savingCafe ? settingsText.cafe.saving : settingsText.cafe.save}
            </Button>
          </form>
        )}
      </section>

      <section className="admin-settings__section" aria-labelledby="tables-title">
        <header className="admin-settings__section-heading">
          <h2 id="tables-title">{settingsText.tables.heading}</h2>
          <p>{settingsText.tables.description}</p>
        </header>
        <form
          className="admin-settings__inline-form"
          noValidate
          onSubmit={(event) => void handleAddTable(event)}
        >
          <label className="admin-settings__field">
            <span>{settingsText.tables.addLabel}</span>
            <input
              required
              maxLength={50}
              value={tableLabel}
              placeholder={settingsText.tables.addPlaceholder}
              onChange={(event) => setTableLabel(event.target.value)}
            />
          </label>
          <Button type="submit" loading={addingTable}>
            {settingsText.tables.add}
          </Button>
        </form>
        {tableError ? (
          <p className="admin-settings__error" role="alert">
            {tableError}
          </p>
        ) : null}
        {tableNotice ? (
          <p className="admin-settings__notice" role="status">
            {tableNotice}
          </p>
        ) : null}
        {data.tables.length === 0 ? (
          <EmptyState
            title={settingsText.tables.emptyTitle}
            description={settingsText.tables.emptyDescription}
          />
        ) : (
          <>
            <ul className="admin-settings__table-list">
              {data.tables.map((table) => {
                const qrState = qrStates[table.id]
                const showQr = qrTableId === table.id
                return (
                  <li className="admin-settings__table" key={table.id}>
                    <div className="admin-settings__table-heading">
                      <div>
                        <h3>{table.label}</h3>
                        <p>{settingsText.tables.codeLabel(table.publicCode)}</p>
                      </div>
                      <strong
                        className={
                          table.isActive
                            ? 'admin-settings__status'
                            : 'admin-settings__status admin-settings__status--inactive'
                        }
                      >
                        {table.isActive
                          ? settingsText.tables.active
                          : settingsText.tables.inactive}
                      </strong>
                    </div>
                    <div className="admin-settings__actions">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyTableId !== null}
                        onClick={() => void toggleQr(table)}
                      >
                        {showQr
                          ? settingsText.tables.hideQr
                          : settingsText.tables.showQr}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        loading={busyTableId === table.id}
                        disabled={busyTableId !== null}
                        onClick={() => void regenerateTableCode(table)}
                      >
                        {settingsText.tables.regenerate}
                      </Button>
                      <Button
                        type="button"
                        variant={table.isActive ? 'danger' : 'secondary'}
                        loading={busyTableId === table.id}
                        disabled={busyTableId !== null}
                        onClick={() => void toggleTable(table)}
                      >
                        {table.isActive
                          ? settingsText.tables.deactivate(table.label)
                          : settingsText.tables.activate(table.label)}
                      </Button>
                    </div>
                    {showQr ? (
                      <div
                        className="admin-settings__qr"
                        aria-label={settingsText.tables.tableLabel(table.label)}
                      >
                        {qrState?.status === 'loading' ? (
                          <Spinner label={settingsText.tables.showQr} />
                        ) : qrState?.status === 'error' ? (
                          <p className="admin-settings__error" role="alert">
                            {settingsText.tables.qrError}
                          </p>
                        ) : qrState?.status === 'ready' ? (
                          <>
                            <img
                              src={qrState.dataUrl}
                              alt={settingsText.tables.tableLabel(table.label)}
                            />
                            <p>
                              <span>{settingsText.tables.qrLinkLabel}: </span>
                              <a href={qrState.url}>{qrState.url}</a>
                            </p>
                            {!table.isActive ? (
                              <p className="admin-settings__hint">
                                {settingsText.tables.inactiveQrNotice}
                              </p>
                            ) : null}
                            <a
                              className="admin-settings__download"
                              href={qrState.dataUrl}
                              download={tableFileName(table.label)}
                            >
                              {settingsText.tables.downloadQr}
                            </a>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            <Button
              type="button"
              variant="secondary"
              loading={printing}
              disabled={busyTableId !== null}
              onClick={() => void printAllTables()}
            >
              {settingsText.tables.printAll}
            </Button>
          </>
        )}
        {printError ? (
          <p className="admin-settings__error" role="alert">
            {printError}
          </p>
        ) : null}
        {printRows ? (
          <section
            className="admin-settings__print-sheet"
            aria-label={settingsText.tables.printSheetLabel}
          >
            <h1>{data.cafe?.displayName ?? settingsText.cafe.printNameFallback}</h1>
            <p>{settingsText.tables.printHeading}</p>
            <div className="admin-settings__print-grid">
              {printRows.map((row) => (
                <article key={row.id} className="admin-settings__print-item">
                  {row.dataUrl ? (
                    <img
                      src={row.dataUrl}
                      alt={settingsText.tables.tableLabel(row.label)}
                    />
                  ) : (
                    <p>{settingsText.tables.printInactive}</p>
                  )}
                  <strong>{row.label}</strong>
                </article>
              ))}
            </div>
          </section>
        ) : null}
      </section>

      <section className="admin-settings__section" aria-labelledby="staff-title">
        <header className="admin-settings__section-heading">
          <h2 id="staff-title">{settingsText.staff.heading}</h2>
          <p>{settingsText.staff.description}</p>
        </header>
        <form
          className="admin-settings__staff-create"
          noValidate
          onSubmit={(event) => void handleCreateStaff(event)}
        >
          <label className="admin-settings__field">
            <span>{settingsText.staff.email}</span>
            <input
              required
              type="email"
              autoComplete="off"
              maxLength={254}
              disabled={staffBusy !== null}
              value={staffEmail}
              onChange={(event) => setStaffEmail(event.target.value)}
            />
          </label>
          <label className="admin-settings__field">
            <span>{settingsText.staff.password}</span>
            <input
              required
              type="password"
              autoComplete="new-password"
              minLength={minimumPasswordLength}
              maxLength={128}
              disabled={staffBusy !== null}
              value={staffPassword}
              onChange={(event) => setStaffPassword(event.target.value)}
            />
            <small>{settingsText.staff.passwordHelp}</small>
          </label>
          <label className="admin-settings__field">
            <span>{settingsText.staff.passwordConfirm}</span>
            <input
              required
              type="password"
              autoComplete="new-password"
              minLength={minimumPasswordLength}
              maxLength={128}
              disabled={staffBusy !== null}
              value={staffPasswordConfirmation}
              onChange={(event) => setStaffPasswordConfirmation(event.target.value)}
            />
          </label>
          <Button
            type="submit"
            loading={staffBusy === 'create'}
            disabled={staffBusy !== null && staffBusy !== 'create'}
          >
            {staffBusy === 'create'
              ? settingsText.staff.creating
              : settingsText.staff.create}
          </Button>
        </form>
        {staffError ? (
          <p className="admin-settings__error" role="alert">
            {staffError}
          </p>
        ) : null}
        {staffNotice ? (
          <p className="admin-settings__notice" role="status">
            {staffNotice}
          </p>
        ) : null}
        {data.staff.length === 0 ? (
          <EmptyState
            title={settingsText.staff.emptyTitle}
            description={settingsText.staff.emptyDescription}
          />
        ) : (
          <ul className="admin-settings__staff-list">
            {data.staff.map((account) => (
              <li className="admin-settings__staff" key={account.userId}>
                <div className="admin-settings__staff-heading">
                  <strong>{account.email}</strong>
                  <span
                    className={
                      account.isActive
                        ? 'admin-settings__status'
                        : 'admin-settings__status admin-settings__status--inactive'
                    }
                  >
                    {account.isActive
                      ? settingsText.staff.accountActive
                      : settingsText.staff.accountInactive}
                  </span>
                </div>
                {account.isActive ? (
                  <div className="admin-settings__actions">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={staffBusy !== null}
                      onClick={() => {
                        setStaffError('')
                        setStaffNotice('')
                        setResetUserId((current) =>
                          current === account.userId ? null : account.userId,
                        )
                        setResetPassword('')
                        setResetPasswordConfirmation('')
                      }}
                    >
                      {settingsText.staff.reset}
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      loading={staffBusy === `deactivate-${account.userId}`}
                      disabled={staffBusy !== null}
                      onClick={() => void deactivateStaff(account)}
                    >
                      {settingsText.staff.deactivate}
                    </Button>
                  </div>
                ) : null}
                {resetUserId === account.userId && account.isActive ? (
                  <form
                    className="admin-settings__reset-form"
                    aria-label={settingsText.staff.resetTitle(account.email)}
                    noValidate
                    onSubmit={(event) => void handleResetPassword(event, account)}
                  >
                    <h3>{settingsText.staff.resetTitle(account.email)}</h3>
                    <label className="admin-settings__field">
                      <span>{settingsText.staff.resetPassword}</span>
                      <input
                        type="password"
                        autoComplete="new-password"
                        minLength={minimumPasswordLength}
                        maxLength={128}
                        required
                        disabled={staffBusy !== null}
                        value={resetPassword}
                        onChange={(event) => setResetPassword(event.target.value)}
                      />
                    </label>
                    <label className="admin-settings__field">
                      <span>{settingsText.staff.resetConfirm}</span>
                      <input
                        type="password"
                        autoComplete="new-password"
                        minLength={minimumPasswordLength}
                        maxLength={128}
                        required
                        disabled={staffBusy !== null}
                        value={resetPasswordConfirmation}
                        onChange={(event) =>
                          setResetPasswordConfirmation(event.target.value)
                        }
                      />
                    </label>
                    <div className="admin-settings__actions">
                      <Button
                        type="submit"
                        loading={staffBusy === `reset-${account.userId}`}
                        disabled={staffBusy !== null}
                      >
                        {settingsText.staff.resetAction}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={staffBusy !== null}
                        onClick={() => setResetUserId(null)}
                      >
                        {settingsText.staff.cancel}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
