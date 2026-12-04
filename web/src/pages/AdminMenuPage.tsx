import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, EmptyState, ErrorState, Field, Spinner } from '../components'
import { useAdminAuth } from '../services/useAdminAuth'
import {
  archiveCategory,
  archiveProduct,
  getAdminMenuData,
  MenuPartialSaveError,
  removeMenuPhoto,
  saveCategory,
  saveOptionGroup,
  saveProduct,
  setProductAvailability,
  uploadMenuPhoto,
  restoreCategory,
  restoreProduct,
} from '../services/adminMenuData'
import type {
  AdminMenuCategory,
  AdminMenuData,
  AdminMenuOptionGroup,
  AdminMenuProduct,
  OptionGroupDraft,
  ProductDraft,
  ProductOptionAssignment,
} from '../services/adminMenuData'
import { teks } from '../teks/id'
import { formatRupiah } from '../utils/format'
import { getMenuPhotoError, getPublicMenuPhotoUrl } from '../utils/menuPhoto'
import './AdminMenuPage.css'

type MenuSection = 'products' | 'categories' | 'options'
type ProductFilter = 'active' | 'archived' | 'all'
type FieldErrors = Record<string, string>
type ProductSubmit = (
  draft: ProductDraft,
  photo: File | null,
  removePhoto: boolean,
) => Promise<void>

const menuText = teks.pages.adminMenu
const integerLimit = 2147483647

function parseNonNegativeInteger(value: string): number | null {
  if (!/^\d+$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed <= integerLimit ? parsed : null
}

function ProductEditor({
  product,
  categories,
  groups,
  saving,
  onSave,
  onCancel,
}: {
  product: AdminMenuProduct | null
  categories: AdminMenuCategory[]
  groups: AdminMenuOptionGroup[]
  saving: boolean
  onSave: ProductSubmit
  onCancel: () => void
}) {
  const [name, setName] = useState(product?.name ?? '')
  const [description, setDescription] = useState(product?.description ?? '')
  const [categoryId, setCategoryId] = useState(
    product?.categoryId ?? categories.find((category) => category.isActive)?.id ?? '',
  )
  const [price, setPrice] = useState(product ? String(product.priceRupiah) : '')
  const [isAvailable, setIsAvailable] = useState(product?.isAvailable ?? true)
  const [isTop, setIsTop] = useState(product?.isTop ?? false)
  const [isRecommended, setIsRecommended] = useState(product?.isRecommended ?? false)
  const [sortOrder, setSortOrder] = useState(String(product?.sortOrder ?? 0))
  const [assignments, setAssignments] = useState<ProductOptionAssignment[]>(
    product?.optionGroups ?? [],
  )
  const [photo, setPhoto] = useState<File | null>(null)
  const [clearPhoto, setClearPhoto] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saveError, setSaveError] = useState('')
  const [savingForm, setSavingForm] = useState(false)

  useEffect(() => {
    if (photoPreview) return () => URL.revokeObjectURL(photoPreview)
  }, [photoPreview])

  const currentImage = photoPreview
    ? photoPreview
    : clearPhoto
      ? null
      : getPublicMenuPhotoUrl(product?.imagePath ?? null)

  function updateAssignment(group: AdminMenuOptionGroup, selected: boolean) {
    setAssignments((current) => {
      const existing = current.find((assignment) => assignment.groupId === group.id)
      if (!selected) {
        return current.filter((assignment) => assignment.groupId !== group.id)
      }
      if (existing) return current
      return [
        ...current,
        {
          groupId: group.id,
          isRequired: false,
          minSelections: 0,
          maxSelections: 1,
          sortOrder: group.sortOrder,
        },
      ]
    })
  }

  function updateAssignmentValue(
    groupId: string,
    key: keyof Omit<ProductOptionAssignment, 'groupId'>,
    value: number | boolean,
  ) {
    setAssignments((current) =>
      current.map((assignment) => {
        if (assignment.groupId !== groupId) return assignment
        if (key === 'isRequired') {
          const required = Boolean(value)
          return {
            ...assignment,
            isRequired: required,
            minSelections: required ? Math.max(1, assignment.minSelections) : 0,
          }
        }
        return { ...assignment, [key]: value }
      }),
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors: FieldErrors = {}
    const trimmedName = name.trim()
    const parsedPrice = parseNonNegativeInteger(price)
    const parsedSortOrder = parseNonNegativeInteger(sortOrder)

    if (!trimmedName) nextErrors.name = menuText.productNameRequired
    else if (trimmedName.length > 120) {
      nextErrors.name = menuText.productNameTooLong
    }
    if (description.trim().length > 500) {
      nextErrors.description = menuText.productDescriptionTooLong
    }
    if (
      !categories.some((category) => category.id === categoryId && category.isActive)
    ) {
      if (categoryId !== product?.categoryId) {
        nextErrors.category = menuText.productCategoryRequired
      }
    }
    if (parsedPrice === null) nextErrors.price = menuText.productPriceInvalid
    if (parsedSortOrder === null) {
      nextErrors.sortOrder = menuText.sortOrderInvalid
    }

    const activeGroupIds = new Set(
      groups.filter((group) => group.isActive).map((group) => group.id),
    )
    for (const assignment of assignments) {
      if (!activeGroupIds.has(assignment.groupId)) continue
      const optionGroup = groups.find((group) => group.id === assignment.groupId)
      const availableChoiceCount =
        optionGroup?.choices.filter((choice) => choice.isActive).length ?? 0
      if (
        assignment.maxSelections < 1 ||
        assignment.minSelections < 0 ||
        assignment.minSelections > assignment.maxSelections
      ) {
        nextErrors[`group-${assignment.groupId}`] = menuText.optionBoundsInvalid
      } else if (assignment.maxSelections > availableChoiceCount) {
        nextErrors[`group-${assignment.groupId}`] =
          menuText.optionMaximumChoices(availableChoiceCount)
      } else if (assignment.isRequired && assignment.minSelections < 1) {
        nextErrors[`group-${assignment.groupId}`] = menuText.optionRequiredMinimum
      } else if (!assignment.isRequired && assignment.minSelections !== 0) {
        nextErrors[`group-${assignment.groupId}`] = menuText.optionOptionalMinimum
      }
    }
    if (photoError) nextErrors.photo = photoError

    setErrors(nextErrors)
    setSaveError('')
    if (Object.keys(nextErrors).length > 0) return

    setSavingForm(true)
    try {
      await onSave(
        {
          id: product?.id,
          categoryId,
          name: trimmedName,
          description: description.trim() || null,
          priceRupiah: parsedPrice!,
          imagePath: product?.imagePath ?? null,
          isAvailable,
          isActive: product?.isActive ?? true,
          isTop,
          isRecommended,
          sortOrder: parsedSortOrder!,
          optionGroups: assignments,
        },
        photo,
        clearPhoto,
      )
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : menuText.productSaveError)
    } finally {
      setSavingForm(false)
    }
  }

  const categoryChoices = categories.filter(
    (category) => category.isActive || category.id === product?.categoryId,
  )

  return (
    <form
      className="admin-menu-form"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      <div className="admin-menu-form__heading">
        <h2>{product ? menuText.editProduct : menuText.addProduct}</h2>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {menuText.cancel}
        </Button>
      </div>
      {saveError ? (
        <p className="admin-menu__error" role="alert">
          {saveError}
        </p>
      ) : null}
      <div className="admin-menu-form__fields">
        <Field
          label={menuText.productName}
          value={name}
          maxLength={120}
          required
          error={errors.name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <label className="ui-field">
          <span className="ui-field__label">{menuText.productDescription}</span>
          <textarea
            className="admin-menu-form__textarea"
            value={description}
            maxLength={500}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={
              errors.description ? 'admin-product-description-error' : undefined
            }
            onChange={(event) => setDescription(event.currentTarget.value)}
          />
          {errors.description ? (
            <span className="ui-field__error" id="admin-product-description-error">
              {errors.description}
            </span>
          ) : null}
        </label>
        <label className="ui-field">
          <span className="ui-field__label">{menuText.productCategory}</span>
          <select
            className="ui-field__input"
            value={categoryId}
            required
            aria-invalid={Boolean(errors.category)}
            aria-describedby={
              errors.category ? 'admin-product-category-error' : undefined
            }
            onChange={(event) => setCategoryId(event.currentTarget.value)}
          >
            <option value="">{menuText.selectCategory}</option>
            {categoryChoices.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
                {!category.isActive ? ` (${menuText.archived})` : ''}
              </option>
            ))}
          </select>
          {errors.category ? (
            <span className="ui-field__error" id="admin-product-category-error">
              {errors.category}
            </span>
          ) : null}
        </label>
        <Field
          label={menuText.productPrice}
          type="number"
          min="0"
          max={integerLimit}
          step="1"
          inputMode="numeric"
          value={price}
          required
          error={errors.price}
          onChange={(event) => setPrice(event.currentTarget.value)}
        />
        <Field
          label={menuText.productSortOrder}
          type="number"
          min="0"
          max={integerLimit}
          step="1"
          inputMode="numeric"
          value={sortOrder}
          required
          error={errors.sortOrder}
          onChange={(event) => setSortOrder(event.currentTarget.value)}
        />
        <label className="ui-field admin-menu-photo">
          <span className="ui-field__label">{menuText.productPhoto}</span>
          {currentImage ? (
            <img
              className="admin-menu-photo__preview"
              src={currentImage}
              alt={menuText.previewPhoto(name || menuText.productName)}
            />
          ) : (
            <span className="admin-menu-photo__initial" aria-hidden="true">
              {Array.from(name.trim())[0]?.toLocaleUpperCase('id-ID') ?? '?'}
            </span>
          )}
          <input
            className="admin-menu-photo__input"
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            aria-describedby={
              errors.photo ? 'admin-product-photo-error' : 'admin-product-photo-help'
            }
            aria-invalid={Boolean(errors.photo)}
            onChange={(event) => {
              const nextFile = event.currentTarget.files?.[0] ?? null
              if (!nextFile) return
              const error = getMenuPhotoError(nextFile)
              setPhotoError(error ?? '')
              setErrors((current) => ({ ...current, photo: error ?? '' }))
              if (!error) {
                setPhoto(nextFile)
                setPhotoPreview(
                  typeof URL.createObjectURL === 'function'
                    ? URL.createObjectURL(nextFile)
                    : null,
                )
                setClearPhoto(false)
              }
              event.currentTarget.value = ''
            }}
          />
          <span className="ui-field__help" id="admin-product-photo-help">
            {menuText.productPhotoHelp}
          </span>
          {product?.imagePath || photo ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setPhoto(null)
                setPhotoPreview(null)
                setPhotoError('')
                setClearPhoto(true)
              }}
            >
              {menuText.productPhotoRemove}
            </Button>
          ) : null}
          {errors.photo ? (
            <span className="ui-field__error" id="admin-product-photo-error">
              {errors.photo}
            </span>
          ) : null}
        </label>
      </div>

      <fieldset className="admin-menu-form__checks">
        <legend>{menuText.productAvailability}</legend>
        <label>
          <input
            type="checkbox"
            checked={isAvailable}
            onChange={(event) => setIsAvailable(event.currentTarget.checked)}
          />
          {menuText.productAvailable}
        </label>
        <label>
          <input
            type="checkbox"
            checked={isTop}
            onChange={(event) => setIsTop(event.currentTarget.checked)}
          />
          {menuText.productTop}
        </label>
        <label>
          <input
            type="checkbox"
            checked={isRecommended}
            onChange={(event) => setIsRecommended(event.currentTarget.checked)}
          />
          {menuText.productRecommended}
        </label>
      </fieldset>

      <fieldset className="admin-menu-form__options">
        <legend>{menuText.productOptionGroups}</legend>
        {groups.length === 0 ? (
          <p>{menuText.noOptionGroups}</p>
        ) : (
          groups.map((group) => {
            const assignment = assignments.find((item) => item.groupId === group.id)
            const groupError = errors[`group-${group.id}`]
            return (
              <div className="admin-menu-form__option" key={group.id}>
                <label className="admin-menu-form__option-name">
                  <input
                    type="checkbox"
                    checked={Boolean(assignment)}
                    disabled={!group.isActive && !assignment}
                    aria-describedby={
                      groupError ? `admin-product-group-${group.id}-error` : undefined
                    }
                    onChange={(event) =>
                      updateAssignment(group, event.currentTarget.checked)
                    }
                  />
                  <span>
                    {group.name}
                    {!group.isActive ? ` (${menuText.inactive})` : ''}
                  </span>
                </label>
                {assignment ? (
                  <div className="admin-menu-form__option-settings">
                    <label>
                      <input
                        type="checkbox"
                        checked={assignment.isRequired}
                        onChange={(event) =>
                          updateAssignmentValue(
                            group.id,
                            'isRequired',
                            event.currentTarget.checked,
                          )
                        }
                      />
                      {menuText.required}
                    </label>
                    <Field
                      label={menuText.minimumSelections}
                      type="number"
                      min="0"
                      max={integerLimit}
                      step="1"
                      value={String(assignment.minSelections)}
                      onChange={(event) => {
                        const value = parseNonNegativeInteger(event.currentTarget.value)
                        if (value !== null) {
                          updateAssignmentValue(group.id, 'minSelections', value)
                        }
                      }}
                    />
                    <Field
                      label={menuText.maximumSelections}
                      type="number"
                      min="1"
                      max={integerLimit}
                      step="1"
                      value={String(assignment.maxSelections)}
                      onChange={(event) => {
                        const value = parseNonNegativeInteger(event.currentTarget.value)
                        if (value !== null) {
                          updateAssignmentValue(group.id, 'maxSelections', value)
                        }
                      }}
                    />
                    <Field
                      label={menuText.productSortOrder}
                      type="number"
                      min="0"
                      max={integerLimit}
                      step="1"
                      value={String(assignment.sortOrder)}
                      onChange={(event) => {
                        const value = parseNonNegativeInteger(event.currentTarget.value)
                        if (value !== null) {
                          updateAssignmentValue(group.id, 'sortOrder', value)
                        }
                      }}
                    />
                    {groupError ? (
                      <p
                        className="ui-field__error"
                        id={`admin-product-group-${group.id}-error`}
                        role="alert"
                      >
                        {groupError}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )
          })
        )}
      </fieldset>
      <div className="admin-menu-form__actions">
        <Button type="submit" loading={saving || savingForm}>
          {menuText.saveProduct}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {menuText.cancel}
        </Button>
      </div>
    </form>
  )
}

function CategoryEditor({
  category,
  categories,
  saving,
  onSave,
  onCancel,
}: {
  category: AdminMenuCategory | null
  categories: AdminMenuCategory[]
  saving: boolean
  onSave: (input: { id?: string; name: string; sortOrder: number }) => Promise<void>
  onCancel: () => void
}) {
  const [name, setName] = useState(category?.name ?? '')
  const [sortOrder, setSortOrder] = useState(String(category?.sortOrder ?? 0))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saveError, setSaveError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    const order = parseNonNegativeInteger(sortOrder)
    const nextErrors: FieldErrors = {}
    if (!trimmed) nextErrors.name = menuText.categoryNameRequired
    else if (trimmed.length > 80) nextErrors.name = menuText.categoryNameTooLong
    else if (
      categories.some(
        (item) =>
          item.id !== category?.id &&
          item.name.toLocaleLowerCase('id-ID') === trimmed.toLocaleLowerCase('id-ID'),
      )
    ) {
      nextErrors.name = menuText.categoryNameDuplicate
    }
    if (order === null) nextErrors.sortOrder = menuText.sortOrderInvalid
    setErrors(nextErrors)
    setSaveError('')
    if (Object.keys(nextErrors).length) return

    try {
      await onSave({ id: category?.id, name: trimmed, sortOrder: order! })
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : menuText.categorySaveError)
    }
  }

  return (
    <form
      className="admin-menu-form admin-menu-form--compact"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      <div className="admin-menu-form__heading">
        <h2>{category ? menuText.editCategory : menuText.addCategory}</h2>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {menuText.cancel}
        </Button>
      </div>
      {saveError ? (
        <p className="admin-menu__error" role="alert">
          {saveError}
        </p>
      ) : null}
      <div className="admin-menu-form__fields">
        <Field
          label={menuText.categoryName}
          value={name}
          maxLength={80}
          required
          error={errors.name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <Field
          label={menuText.categorySortOrder}
          type="number"
          min="0"
          max={integerLimit}
          step="1"
          value={sortOrder}
          required
          error={errors.sortOrder}
          onChange={(event) => setSortOrder(event.currentTarget.value)}
        />
      </div>
      <div className="admin-menu-form__actions">
        <Button type="submit" loading={saving}>
          {menuText.saveCategory}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {menuText.cancel}
        </Button>
      </div>
    </form>
  )
}

type ChoiceFormItem = {
  id?: string
  name: string
  priceDeltaRupiah: string
  isActive: boolean
  sortOrder: string
}

function OptionGroupEditor({
  group,
  saving,
  onSave,
  onCancel,
}: {
  group: AdminMenuOptionGroup | null
  saving: boolean
  onSave: (draft: OptionGroupDraft) => Promise<void>
  onCancel: () => void
}) {
  const [name, setName] = useState(group?.name ?? '')
  const [isActive, setIsActive] = useState(group?.isActive ?? true)
  const [sortOrder, setSortOrder] = useState(String(group?.sortOrder ?? 0))
  const [choices, setChoices] = useState<ChoiceFormItem[]>(
    group?.choices.map((choice) => ({
      id: choice.id,
      name: choice.name,
      priceDeltaRupiah: String(choice.priceDeltaRupiah),
      isActive: choice.isActive,
      sortOrder: String(choice.sortOrder),
    })) ?? [],
  )
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saveError, setSaveError] = useState('')

  function updateChoice(index: number, patch: Partial<ChoiceFormItem>) {
    setChoices((current) =>
      current.map((choice, choiceIndex) =>
        choiceIndex === index ? { ...choice, ...patch } : choice,
      ),
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors: FieldErrors = {}
    const trimmedName = name.trim()
    const groupOrder = parseNonNegativeInteger(sortOrder)
    if (!trimmedName) nextErrors.name = menuText.optionGroupNameRequired
    if (groupOrder === null) nextErrors.sortOrder = menuText.sortOrderInvalid

    const parsedChoices = choices.map((choice, index) => {
      const trimmedChoiceName = choice.name.trim()
      const priceDeltaRupiah = parseNonNegativeInteger(choice.priceDeltaRupiah)
      const choiceOrder = parseNonNegativeInteger(choice.sortOrder)
      if (!trimmedChoiceName) {
        nextErrors[`choice-name-${index}`] = menuText.choiceNameRequired
      } else if (trimmedChoiceName.length > 80) {
        nextErrors[`choice-name-${index}`] = menuText.choiceNameTooLong
      }
      if (priceDeltaRupiah === null) {
        nextErrors[`choice-price-${index}`] = menuText.choicePriceInvalid
      }
      if (choiceOrder === null) {
        nextErrors[`choice-order-${index}`] = menuText.sortOrderInvalid
      }
      return {
        id: choice.id,
        name: trimmedChoiceName,
        priceDeltaRupiah,
        isActive: choice.isActive,
        sortOrder: choiceOrder,
      }
    })
    const duplicateNames = new Set<string>()
    for (const choice of parsedChoices) {
      const foldedName = choice.name.toLocaleLowerCase('id-ID')
      if (duplicateNames.has(foldedName)) {
        nextErrors.choices = menuText.choiceNamesDuplicate
      }
      duplicateNames.add(foldedName)
    }
    if (isActive && !parsedChoices.some((choice) => choice.isActive)) {
      nextErrors.choices = menuText.optionGroupSaveError
    }

    setErrors(nextErrors)
    setSaveError('')
    if (Object.keys(nextErrors).length) return

    try {
      await onSave({
        id: group?.id,
        name: trimmedName,
        isActive,
        sortOrder: groupOrder!,
        choices: parsedChoices.map((choice) => ({
          id: choice.id,
          name: choice.name,
          priceDeltaRupiah: choice.priceDeltaRupiah!,
          isActive: choice.isActive,
          sortOrder: choice.sortOrder!,
        })),
      })
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : menuText.optionGroupSaveError,
      )
    }
  }

  return (
    <form
      className="admin-menu-form"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      <div className="admin-menu-form__heading">
        <h2>{group ? menuText.editOptionGroup : menuText.addOptionGroup}</h2>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {menuText.cancel}
        </Button>
      </div>
      {saveError ? (
        <p className="admin-menu__error" role="alert">
          {saveError}
        </p>
      ) : null}
      <div className="admin-menu-form__fields">
        <Field
          label={menuText.optionGroupName}
          value={name}
          maxLength={80}
          required
          error={errors.name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <Field
          label={menuText.optionGroupSortOrder}
          type="number"
          min="0"
          max={integerLimit}
          step="1"
          value={sortOrder}
          required
          error={errors.sortOrder}
          onChange={(event) => setSortOrder(event.currentTarget.value)}
        />
        <label className="admin-menu-form__check">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(event) => setIsActive(event.currentTarget.checked)}
          />
          {menuText.optionGroupActive}
        </label>
      </div>
      <fieldset className="admin-menu-choices">
        <legend>{menuText.optionTab}</legend>
        {choices.map((choice, index) => (
          <div className="admin-menu-choice" key={choice.id ?? `new-${index}`}>
            <Field
              label={menuText.choiceName}
              value={choice.name}
              maxLength={80}
              required
              error={errors[`choice-name-${index}`]}
              onChange={(event) =>
                updateChoice(index, { name: event.currentTarget.value })
              }
            />
            <Field
              label={menuText.choicePrice}
              type="number"
              min="0"
              max={integerLimit}
              step="1"
              inputMode="numeric"
              value={choice.priceDeltaRupiah}
              required
              error={errors[`choice-price-${index}`]}
              onChange={(event) =>
                updateChoice(index, {
                  priceDeltaRupiah: event.currentTarget.value,
                })
              }
            />
            <Field
              label={menuText.choiceSortOrder}
              type="number"
              min="0"
              max={integerLimit}
              step="1"
              value={choice.sortOrder}
              required
              error={errors[`choice-order-${index}`]}
              onChange={(event) =>
                updateChoice(index, { sortOrder: event.currentTarget.value })
              }
            />
            <label className="admin-menu-form__check">
              <input
                type="checkbox"
                checked={choice.isActive}
                onChange={(event) =>
                  updateChoice(index, { isActive: event.currentTarget.checked })
                }
              />
              {menuText.choiceActive}
            </label>
            {!choice.id ? (
              <Button
                type="button"
                variant="danger"
                onClick={() =>
                  setChoices((current) =>
                    current.filter((_, choiceIndex) => choiceIndex !== index),
                  )
                }
              >
                {menuText.cancel}
              </Button>
            ) : null}
          </div>
        ))}
        {errors.choices ? <p className="ui-field__error">{errors.choices}</p> : null}
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            setChoices((current) => [
              ...current,
              {
                name: '',
                priceDeltaRupiah: '0',
                isActive: true,
                sortOrder: String(current.length + 1),
              },
            ])
          }
        >
          {menuText.addChoice}
        </Button>
      </fieldset>
      <div className="admin-menu-form__actions">
        <Button type="submit" loading={saving}>
          {menuText.saveOptionGroup}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {menuText.cancel}
        </Button>
      </div>
    </form>
  )
}

export function AdminMenuPage() {
  const { role } = useAdminAuth()
  const [menu, setMenu] = useState<AdminMenuData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [section, setSection] = useState<MenuSection>('products')
  const [filter, setFilter] = useState<ProductFilter>('active')
  const [search, setSearch] = useState('')
  const [editingProduct, setEditingProduct] = useState<AdminMenuProduct | null>(null)
  const [addingProduct, setAddingProduct] = useState(false)
  const [editingCategory, setEditingCategory] = useState<AdminMenuCategory | null>(null)
  const [addingCategory, setAddingCategory] = useState(false)
  const [editingGroup, setEditingGroup] = useState<AdminMenuOptionGroup | null>(null)
  const [addingGroup, setAddingGroup] = useState(false)
  const [saving, setSaving] = useState(false)
  const [busyProduct, setBusyProduct] = useState<string | null>(null)
  const [pageError, setPageError] = useState('')
  const [pageNotice, setPageNotice] = useState('')

  useEffect(() => {
    document.title = `${menuText.title} | Makan Kuy`
  }, [])

  const refreshMenu = useCallback(
    async (showLoading = false) => {
      if (!role) {
        setLoading(false)
        return null
      }
      if (showLoading) setLoading(true)
      setLoadError(false)
      try {
        const nextMenu = await getAdminMenuData(role)
        setMenu(nextMenu)
        return nextMenu
      } catch (error) {
        console.error('Menu administration data could not be loaded.', error)
        setLoadError(true)
        return null
      } finally {
        setLoading(false)
      }
    },
    [role],
  )

  useEffect(() => {
    void refreshMenu(true)
  }, [refreshMenu])

  const categoryById = useMemo(
    () => new Map(menu?.categories.map((category) => [category.id, category]) ?? []),
    [menu?.categories],
  )

  const products = (menu?.products ?? [])
    .filter((product) => {
      if (role === 'staf' && !product.isActive) return false
      if (filter === 'active' && !product.isActive) return false
      if (filter === 'archived' && product.isActive) return false
      const categoryName = categoryById.get(product.categoryId)?.name ?? ''
      return `${product.name} ${categoryName}`
        .toLocaleLowerCase('id-ID')
        .includes(search.trim().toLocaleLowerCase('id-ID'))
    })
    .sort(
      (left, right) =>
        left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
    )

  function clearForm() {
    setAddingProduct(false)
    setEditingProduct(null)
    setAddingCategory(false)
    setEditingCategory(null)
    setAddingGroup(false)
    setEditingGroup(null)
    setPageError('')
    setPageNotice('')
  }

  async function handleSaveProduct(
    draft: ProductDraft,
    photo: File | null,
    clearPhoto: boolean,
  ) {
    let uploadedPath: string | null = null
    const oldImagePath = editingProduct?.imagePath ?? null
    setPageError('')
    setPageNotice('')
    setSaving(true)

    try {
      if (photo) uploadedPath = await uploadMenuPhoto(photo)
      const imagePath = uploadedPath ?? (clearPhoto ? null : oldImagePath)
      await saveProduct({ ...draft, imagePath })

      if (oldImagePath && imagePath !== oldImagePath && !oldImagePath.includes('://')) {
        try {
          await removeMenuPhoto(oldImagePath)
        } catch (error) {
          console.error('The previous menu photo could not be removed.', error)
          setPageNotice(menuText.photoCleanupError)
        }
      }
      setAddingProduct(false)
      setEditingProduct(null)
      await refreshMenu()
    } catch (error) {
      if (error instanceof MenuPartialSaveError) {
        const refreshedMenu = await refreshMenu()
        const savedProduct = refreshedMenu?.products.find(
          (product) => product.id === error.recordId,
        )
        if (savedProduct) {
          if (!draft.id) setPageError(error.message)
          setAddingProduct(false)
          setEditingProduct(savedProduct)
        }
      } else if (uploadedPath) {
        try {
          await removeMenuPhoto(uploadedPath)
        } catch (cleanupError) {
          console.error('An unused menu photo could not be removed.', cleanupError)
        }
      }
      throw error
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveCategory(input: {
    id?: string
    name: string
    sortOrder: number
  }) {
    setSaving(true)
    setPageError('')
    try {
      await saveCategory(input)
      setAddingCategory(false)
      setEditingCategory(null)
      await refreshMenu()
    } finally {
      setSaving(false)
    }
  }

  async function handleArchiveCategory(category: AdminMenuCategory) {
    if (!window.confirm(menuText.archiveCategoryConfirm(category.name))) return
    setBusyProduct(category.id)
    setPageError('')
    setPageNotice('')
    try {
      await archiveCategory(category.id)
      setPageNotice(menuText.categoryArchived)
      await refreshMenu()
    } catch (error) {
      setPageError(error instanceof Error ? error.message : menuText.archiveFailed)
    } finally {
      setBusyProduct(null)
    }
  }

  async function handleRestoreCategory(category: AdminMenuCategory) {
    setBusyProduct(category.id)
    setPageError('')
    setPageNotice('')
    try {
      await restoreCategory(category.id)
      setPageNotice(menuText.categoryRestored)
      await refreshMenu()
    } catch (error) {
      setPageError(error instanceof Error ? error.message : menuText.archiveFailed)
    } finally {
      setBusyProduct(null)
    }
  }

  async function handleSaveOptionGroup(draft: OptionGroupDraft) {
    setSaving(true)
    setPageError('')
    try {
      await saveOptionGroup(draft)
      setAddingGroup(false)
      setEditingGroup(null)
      await refreshMenu()
    } catch (error) {
      if (error instanceof MenuPartialSaveError) {
        const refreshedMenu = await refreshMenu()
        const savedGroup = refreshedMenu?.optionGroups.find(
          (group) => group.id === error.recordId,
        )
        if (savedGroup) {
          if (!draft.id) setPageError(error.message)
          setAddingGroup(false)
          setEditingGroup(savedGroup)
        }
      }
      throw error
    } finally {
      setSaving(false)
    }
  }

  async function handleAvailability(product: AdminMenuProduct) {
    setBusyProduct(product.id)
    setPageError('')
    setPageNotice('')
    try {
      await setProductAvailability(product.id, !product.isAvailable)
      setPageNotice(menuText.availabilityUpdated)
      await refreshMenu()
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : menuText.availabilityUpdateError,
      )
    } finally {
      setBusyProduct(null)
    }
  }

  async function handleArchiveProduct(product: AdminMenuProduct) {
    if (!window.confirm(menuText.archiveProductConfirm(product.name))) return
    setBusyProduct(product.id)
    setPageError('')
    setPageNotice('')
    try {
      await archiveProduct(product.id)
      setPageNotice(menuText.productArchived)
      await refreshMenu()
    } catch (error) {
      setPageError(error instanceof Error ? error.message : menuText.archiveFailed)
    } finally {
      setBusyProduct(null)
    }
  }

  async function handleRestoreProduct(product: AdminMenuProduct) {
    setBusyProduct(product.id)
    setPageError('')
    setPageNotice('')
    try {
      await restoreProduct(product.id)
      setPageNotice(menuText.productRestored)
      await refreshMenu()
    } catch (error) {
      setPageError(error instanceof Error ? error.message : menuText.archiveFailed)
    } finally {
      setBusyProduct(null)
    }
  }

  if (loading && !menu) {
    return (
      <main className="admin-menu" aria-busy="true">
        <h1>{menuText.heading}</h1>
        <Spinner label={menuText.loading} />
      </main>
    )
  }

  if (loadError && !menu) {
    return (
      <main className="admin-menu">
        <h1>{menuText.heading}</h1>
        <ErrorState
          title={menuText.loadErrorTitle}
          description={menuText.loadErrorDescription}
          retryLabel={menuText.retry}
          onRetry={() => void refreshMenu(true)}
        />
      </main>
    )
  }

  if (!menu) return null

  const activeCategories = menu.categories.filter((category) => category.isActive)

  return (
    <main className="admin-menu" aria-labelledby="admin-menu-title">
      <header className="admin-menu__header">
        <div>
          <h1 id="admin-menu-title">{menuText.heading}</h1>
          {role === 'staf' ? <p>{menuText.roleStaffNote}</p> : null}
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void refreshMenu(true)}
          loading={loading}
        >
          {teks.ui.retry}
        </Button>
      </header>

      {loadError ? (
        <div className="admin-menu__error" role="alert">
          <p>{menuText.loadErrorDescription}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void refreshMenu(true)}
          >
            {menuText.retry}
          </Button>
        </div>
      ) : null}
      {pageError ? (
        <p className="admin-menu__error" role="alert">
          {pageError}
        </p>
      ) : null}
      {pageNotice ? (
        <p className="admin-menu__notice" role="status">
          {pageNotice}
        </p>
      ) : null}

      {role === 'admin' ? (
        <div className="admin-menu__tabs" role="group" aria-label={menuText.heading}>
          {(
            [
              ['products', menuText.productTab],
              ['categories', menuText.categoryTab],
              ['options', menuText.optionTab],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={section === id}
              className={section === id ? 'is-selected' : ''}
              onClick={() => {
                clearForm()
                setSection(id)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {role === 'staf' || section === 'products' ? (
        <section
          className="admin-menu__section"
          aria-labelledby="admin-menu-products-title"
        >
          <div className="admin-menu__section-heading">
            <h2 id="admin-menu-products-title">{menuText.productTab}</h2>
            {role === 'admin' && !addingProduct && !editingProduct ? (
              <Button
                type="button"
                onClick={() => {
                  clearForm()
                  setAddingProduct(true)
                }}
                disabled={activeCategories.length === 0}
              >
                {menuText.addProduct}
              </Button>
            ) : null}
          </div>
          {role === 'admin' ? (
            <div className="admin-menu__toolbar">
              <Field
                label={menuText.productSearch}
                type="search"
                placeholder={menuText.searchPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
              />
              <div
                role="group"
                aria-label={menuText.productTab}
                className="admin-menu__filters"
              >
                {(
                  [
                    ['active', menuText.activeProducts],
                    ['archived', menuText.archivedProducts],
                    ['all', menuText.allProducts],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={filter === id}
                    className={filter === id ? 'is-selected' : ''}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {menu.products.length === 0 ? (
            <EmptyState
              title={menuText.productsEmptyTitle}
              description={menuText.productsEmptyDescription}
              action={
                role === 'admin' && activeCategories.length > 0 ? (
                  <Button type="button" onClick={() => setAddingProduct(true)}>
                    {menuText.addProduct}
                  </Button>
                ) : role === 'admin' ? (
                  <p>{menuText.noActiveCategory}</p>
                ) : undefined
              }
            />
          ) : products.length === 0 ? (
            <p className="admin-menu__empty">{menuText.productsFilteredEmpty}</p>
          ) : (
            <ul className="admin-menu-products">
              {products.map((product) => {
                const category = categoryById.get(product.categoryId)
                const photoUrl = getPublicMenuPhotoUrl(product.imagePath)
                return (
                  <li className="admin-menu-product" key={product.id}>
                    <div className="admin-menu-product__identity">
                      {photoUrl ? (
                        <img src={photoUrl} alt="" loading="lazy" />
                      ) : (
                        <span aria-hidden="true">
                          {Array.from(product.name.trim())[0]?.toLocaleUpperCase(
                            'id-ID',
                          ) ?? '?'}
                        </span>
                      )}
                      <div>
                        <h3>{product.name}</h3>
                        <p>{category?.name ?? menuText.archived}</p>
                        {product.description ? <p>{product.description}</p> : null}
                        <p className="admin-menu-product__flags">
                          {product.isTop ? menuText.productTop : null}
                          {product.isTop && product.isRecommended ? ' · ' : null}
                          {product.isRecommended ? menuText.productRecommended : null}
                        </p>
                      </div>
                    </div>
                    <p className="admin-menu-product__price">
                      {formatRupiah(product.priceRupiah)}
                    </p>
                    <p className="admin-menu-product__status">
                      {product.isActive
                        ? product.isAvailable
                          ? menuText.statusAvailable
                          : menuText.statusSoldOut
                        : menuText.statusArchived}
                    </p>
                    <div className="admin-menu-product__actions">
                      {product.isActive ? (
                        <Button
                          type="button"
                          variant="secondary"
                          loading={busyProduct === product.id}
                          onClick={() => void handleAvailability(product)}
                        >
                          {menuText.availabilityAction(
                            product.name,
                            !product.isAvailable,
                          )}
                        </Button>
                      ) : null}
                      {role === 'admin' ? (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              clearForm()
                              setEditingProduct(product)
                            }}
                          >
                            {menuText.edit}
                          </Button>
                          {product.isActive ? (
                            <Button
                              type="button"
                              variant="danger"
                              loading={busyProduct === product.id}
                              onClick={() => void handleArchiveProduct(product)}
                            >
                              {menuText.archive}
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="secondary"
                              loading={busyProduct === product.id}
                              onClick={() => void handleRestoreProduct(product)}
                            >
                              {menuText.restore}
                            </Button>
                          )}
                        </>
                      ) : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {addingProduct || editingProduct ? (
            <ProductEditor
              key={editingProduct?.id ?? 'new'}
              product={editingProduct}
              categories={menu.categories}
              groups={menu.optionGroups}
              saving={saving}
              onSave={handleSaveProduct}
              onCancel={clearForm}
            />
          ) : null}
        </section>
      ) : null}

      {role === 'admin' && section === 'categories' ? (
        <section
          className="admin-menu__section"
          aria-labelledby="admin-menu-categories-title"
        >
          <div className="admin-menu__section-heading">
            <h2 id="admin-menu-categories-title">{menuText.categoryTab}</h2>
            {!addingCategory && !editingCategory ? (
              <Button type="button" onClick={() => setAddingCategory(true)}>
                {menuText.addCategory}
              </Button>
            ) : null}
          </div>
          {menu.categories.length === 0 ? (
            <EmptyState
              title={menuText.categoriesEmptyTitle}
              description={menuText.categoriesEmptyDescription}
            />
          ) : (
            <ul className="admin-menu-simple-list">
              {menu.categories.map((category) => (
                <li key={category.id}>
                  <span className="admin-menu-simple-list__order">
                    {category.sortOrder}
                  </span>
                  <strong>{category.name}</strong>
                  <span>{category.isActive ? menuText.active : menuText.archived}</span>
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        clearForm()
                        setEditingCategory(category)
                      }}
                    >
                      {menuText.edit}
                    </Button>
                    {category.isActive ? (
                      <Button
                        type="button"
                        variant="danger"
                        loading={busyProduct === category.id}
                        onClick={() => void handleArchiveCategory(category)}
                      >
                        {menuText.archive}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        loading={busyProduct === category.id}
                        onClick={() => void handleRestoreCategory(category)}
                      >
                        {menuText.restore}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {addingCategory || editingCategory ? (
            <CategoryEditor
              key={editingCategory?.id ?? 'new'}
              category={editingCategory}
              categories={menu.categories}
              saving={saving}
              onSave={handleSaveCategory}
              onCancel={clearForm}
            />
          ) : null}
        </section>
      ) : null}

      {role === 'admin' && section === 'options' ? (
        <section
          className="admin-menu__section"
          aria-labelledby="admin-menu-options-title"
        >
          <div className="admin-menu__section-heading">
            <h2 id="admin-menu-options-title">{menuText.optionTab}</h2>
            {!addingGroup && !editingGroup ? (
              <Button type="button" onClick={() => setAddingGroup(true)}>
                {menuText.addOptionGroup}
              </Button>
            ) : null}
          </div>
          {menu.optionGroups.length === 0 ? (
            <EmptyState
              title={menuText.optionGroupsEmptyTitle}
              description={menuText.optionGroupsEmptyDescription}
            />
          ) : (
            <ul className="admin-menu-simple-list admin-menu-groups">
              {menu.optionGroups.map((group) => (
                <li key={group.id}>
                  <span className="admin-menu-simple-list__order">
                    {group.sortOrder}
                  </span>
                  <div>
                    <strong>{group.name}</strong>
                    <span>
                      {menuText.activeChoicesCount(
                        group.choices.filter((choice) => choice.isActive).length,
                      )}
                    </span>
                  </div>
                  <span>{group.isActive ? menuText.active : menuText.inactive}</span>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      clearForm()
                      setEditingGroup(group)
                    }}
                  >
                    {menuText.edit}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {addingGroup || editingGroup ? (
            <OptionGroupEditor
              key={editingGroup?.id ?? 'new'}
              group={editingGroup}
              saving={saving}
              onSave={handleSaveOptionGroup}
              onCancel={clearForm}
            />
          ) : null}
        </section>
      ) : null}
    </main>
  )
}
