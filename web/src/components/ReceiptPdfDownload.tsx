import { useMemo } from 'react'
import {
  Document,
  Font,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
  usePDF,
} from '@react-pdf/renderer'
import interRegular from '@fontsource/inter/files/inter-latin-400-normal.woff?url'
import interSemiBold from '@fontsource/inter/files/inter-latin-600-normal.woff?url'
import { Button } from './Button'
import type {
  OrderKitchenStatus,
  OrderPaymentStatus,
  OrderReceiptData,
} from '../services/orderData'
import { formatRupiah, formatWita } from '../utils/format'
import { teks } from '../teks/id'

Font.register({
  family: 'Inter',
  fonts: [
    { src: interRegular, fontWeight: 400 },
    { src: interSemiBold, fontWeight: 600 },
  ],
})

type ReceiptProps = {
  orderNumber: string
  receipt: OrderReceiptData
  sandboxMode: boolean
  paymentStatus: OrderPaymentStatus
  kitchenStatus: OrderKitchenStatus
}

function isCancelled({
  paymentStatus,
  kitchenStatus,
}: Pick<ReceiptProps, 'paymentStatus' | 'kitchenStatus'>): boolean {
  return paymentStatus === 'perlu_dikembalikan' || kitchenStatus === 'dibatalkan'
}

const pdfStyles = StyleSheet.create({
  page: {
    paddingTop: 12,
    paddingRight: 14,
    paddingBottom: 12,
    paddingLeft: 14,
    color: '#1F2937',
    fontFamily: 'Inter',
    fontSize: 9,
  },
  header: {
    alignItems: 'center',
    marginBottom: 8,
    textAlign: 'center',
  },
  logo: {
    width: 44,
    height: 44,
    marginBottom: 4,
    objectFit: 'contain',
  },
  cafeName: {
    fontSize: 14,
    fontWeight: 600,
    marginBottom: 3,
  },
  cafeInfo: {
    marginTop: 2,
    textAlign: 'center',
  },
  sandbox: {
    marginBottom: 8,
    padding: 4,
    color: '#9A3412',
    backgroundColor: '#FFF7ED',
    fontSize: 8,
    fontWeight: 600,
    textAlign: 'center',
  },
  metadata: {
    gap: 3,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    color: '#4B5563',
  },
  value: {
    flexShrink: 1,
    textAlign: 'right',
  },
  divider: {
    borderBottomWidth: 0.6,
    borderBottomColor: '#9CA3AF',
    marginVertical: 5,
  },
  sectionTitle: {
    marginBottom: 4,
    fontWeight: 600,
  },
  item: {
    marginBottom: 6,
  },
  itemName: {
    fontWeight: 600,
    marginBottom: 2,
  },
  itemDetail: {
    color: '#4B5563',
    marginTop: 1,
  },
  totals: {
    gap: 3,
    marginTop: 3,
  },
  grandTotal: {
    marginTop: 3,
    paddingTop: 4,
    borderTopWidth: 0.6,
    borderTopColor: '#9CA3AF',
    fontWeight: 600,
  },
  status: {
    marginTop: 8,
    padding: 4,
    borderWidth: 1,
    borderColor: '#1F2937',
    fontWeight: 600,
    textAlign: 'center',
  },
  cancelled: {
    borderColor: '#B91C1C',
    color: '#B91C1C',
  },
  refund: {
    marginTop: 4,
    color: '#4B5563',
    textAlign: 'center',
  },
  closing: {
    marginTop: 8,
    textAlign: 'center',
  },
})

function ReceiptPdfDocument({
  orderNumber,
  receipt,
  sandboxMode,
  paymentStatus,
  kitchenStatus,
}: ReceiptProps) {
  const cancelled = isCancelled({ paymentStatus, kitchenStatus })

  return (
    <Document title={`Nota ${orderNumber}`} language="id-ID">
      <Page size="A6" style={pdfStyles.page} wrap>
        <View style={pdfStyles.header}>
          {receipt.logoUrl ? (
            <Image style={pdfStyles.logo} src={receipt.logoUrl} />
          ) : null}
          <Text style={pdfStyles.cafeName}>{receipt.cafeName}</Text>
          {receipt.address?.trim() ? (
            <Text style={pdfStyles.cafeInfo}>{receipt.address}</Text>
          ) : null}
          {receipt.contact?.trim() ? (
            <Text style={pdfStyles.cafeInfo}>{receipt.contact}</Text>
          ) : null}
        </View>
        {sandboxMode ? (
          <Text style={pdfStyles.sandbox}>
            {teks.pages.receipt.sandboxMarker}
          </Text>
        ) : null}

        <View style={pdfStyles.metadata}>
          <View style={pdfStyles.row}>
            <Text style={pdfStyles.label}>{teks.pages.receipt.orderNumber}</Text>
            <Text style={pdfStyles.value}>{orderNumber}</Text>
          </View>
          <View style={pdfStyles.row}>
            <Text style={pdfStyles.label}>{teks.pages.receipt.paidAt}</Text>
            <Text style={pdfStyles.value}>{formatWita(receipt.paidAt)}</Text>
          </View>
          <View style={pdfStyles.row}>
            <Text style={pdfStyles.label}>{teks.pages.receipt.customer}</Text>
            <Text style={pdfStyles.value}>{receipt.customerName}</Text>
          </View>
          <View style={pdfStyles.row}>
            <Text style={pdfStyles.label}>{teks.pages.receipt.table}</Text>
            <Text style={pdfStyles.value}>{receipt.tableLabel}</Text>
          </View>
        </View>

        <View style={pdfStyles.divider} />
        <Text style={pdfStyles.sectionTitle}>{teks.pages.receipt.items}</Text>
        {receipt.items.map((item, index) => (
          <View
            key={`${item.productId ?? item.name}-${index}`}
            style={pdfStyles.item}
          >
            <Text style={pdfStyles.itemName}>
              {item.quantity} × {item.name}
            </Text>
            {item.options.map((option, optionIndex) => (
              <Text
                key={`${option.group}-${option.choice}-${optionIndex}`}
                style={pdfStyles.itemDetail}
              >
                {option.group}: {option.choice}
              </Text>
            ))}
            {item.note ? (
              <Text style={pdfStyles.itemDetail}>
                {teks.pages.receipt.note}: {item.note}
              </Text>
            ) : null}
            <Text style={pdfStyles.itemDetail}>
              {teks.pages.receipt.unitPrice}:{' '}
              {formatRupiah(item.unitTotalRupiah)}
            </Text>
            <Text style={pdfStyles.itemDetail}>
              {teks.pages.receipt.itemSubtotal}:{' '}
              {formatRupiah(item.subtotalRupiah)}
            </Text>
          </View>
        ))}

        <View style={pdfStyles.divider} />
        <View style={pdfStyles.totals}>
          <View style={pdfStyles.row}>
            <Text>{teks.pages.cart.subtotal}</Text>
            <Text>{formatRupiah(receipt.subtotalRupiah)}</Text>
          </View>
          {receipt.taxRupiah > 0 ? (
            <View style={pdfStyles.row}>
              <Text>{teks.pages.cart.tax}</Text>
              <Text>{formatRupiah(receipt.taxRupiah)}</Text>
            </View>
          ) : null}
          {receipt.serviceFeeRupiah > 0 ? (
            <View style={pdfStyles.row}>
              <Text>{teks.pages.cart.serviceFee}</Text>
              <Text>{formatRupiah(receipt.serviceFeeRupiah)}</Text>
            </View>
          ) : null}
          <View style={[pdfStyles.row, pdfStyles.grandTotal]}>
            <Text>{teks.pages.cart.total}</Text>
            <Text>{formatRupiah(receipt.totalRupiah)}</Text>
          </View>
        </View>

        <View style={pdfStyles.divider} />
        <View style={pdfStyles.metadata}>
          <View style={pdfStyles.row}>
            <Text style={pdfStyles.label}>{teks.pages.cart.paymentTitle}</Text>
            <Text style={pdfStyles.value}>
              {receipt.paymentMethod === 'qris'
                ? teks.pages.cart.qris
                : teks.pages.cart.cashier}
            </Text>
          </View>
          <View style={pdfStyles.row}>
            <Text style={pdfStyles.label}>
              {teks.pages.receipt.paymentReference}
            </Text>
            <Text style={pdfStyles.value}>
              {receipt.paymentReference ?? teks.pages.receipt.referencePending}
            </Text>
          </View>
        </View>
        <Text style={[pdfStyles.status, cancelled ? pdfStyles.cancelled : {}]}>
          {cancelled
            ? teks.pages.receipt.cancelled
            : teks.pages.receipt.paid}
        </Text>
        {cancelled ? (
          <Text style={pdfStyles.refund}>{teks.pages.receipt.refundNote}</Text>
        ) : null}
        <Text style={pdfStyles.closing}>{teks.pages.receipt.closing}</Text>
      </Page>
    </Document>
  )
}

export function ReceiptPdfDownload(props: ReceiptProps) {
  const { orderNumber, receipt, sandboxMode, paymentStatus, kitchenStatus } =
    props
  const document = useMemo(
    () => (
      <ReceiptPdfDocument
        orderNumber={orderNumber}
        receipt={receipt}
        sandboxMode={sandboxMode}
        paymentStatus={paymentStatus}
        kitchenStatus={kitchenStatus}
      />
    ),
    [orderNumber, receipt, sandboxMode, paymentStatus, kitchenStatus],
  )
  const [instance, updateInstance] = usePDF({ document })
  const fileName = `Nota-${orderNumber}.pdf`

  function handleDownload() {
    if (!instance.url || instance.loading) return
    const link = window.document.createElement('a')
    link.href = instance.url
    link.download = fileName
    window.document.body.append(link)
    link.click()
    link.remove()
  }

  if (instance.error) {
    return (
      <div className="receipt-download">
        <p className="receipt-download__error" role="alert">
          {teks.pages.receipt.pdfError}
        </p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => updateInstance(document)}
        >
          {teks.pages.receipt.retryPdf}
        </Button>
      </div>
    )
  }

  return (
    <Button
      type="button"
      disabled={instance.loading || !instance.url}
      aria-busy={instance.loading || undefined}
      onClick={handleDownload}
    >
      {instance.loading
        ? teks.pages.receipt.preparingPdf
        : teks.pages.receipt.downloadPdf}
    </Button>
  )
}
