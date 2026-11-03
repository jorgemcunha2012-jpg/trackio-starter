import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Loader2,
  LockKeyhole,
  LogOut,
  Mail,
  PackageCheck,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Truck,
  AlertCircle,
  MessageCircle,
  CalendarDays,
  Send,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { api, labels, date, shortDate } from "@/lib/api";

type User = {
  email?: string;
  admin: boolean;
  master?: boolean;
  lookupType?: string;
  identifier?: string;
};
type Order = {
  id: string;
  number: string;
  product: string;
  status: string;
  paid_at: number;
  due_at: number;
  dispatch_after: number;
  tracking_code: string | null;
  shipped_at: number | null;
  delivered_at: number | null;
  name?: string;
  buyer_name?: string;
  email?: string;
  phone?: string;
  store_name?: string;
  events?: { status: string; description: string; at: number }[];
};
function messageTime(message:{status:string;sent_at?:number|null;due_at:number;created_at:number;last_error?:string|null}) {
  if (message.status === "pending") return `Agendado para ${date(message.due_at)}`;
  if (message.status === "sending") return `Em envio desde ${date(message.created_at)}`;
  if (message.status === "failed") return `Falhou em ${date(message.sent_at || message.created_at)}`;
  return `Enviado em ${date(message.sent_at || message.created_at)}`;
}
function Brand() {
  return (
    <a className="brand" href="/" aria-label="Trackio, início">
      <svg className="brand-mark" viewBox="0 0 38 38" aria-hidden="true">
        <rect x="1.5" y="1.5" width="35" height="35" rx="9" />
        <path d="M10 11h16v9.5h-8V28" />
        <circle cx="10" cy="11" r="2.4" />
        <circle cx="18" cy="28" r="2.4" />
      </svg>
      <span className="brand-word">
        track<span>io</span>
      </span>
    </a>
  );
}
function Badge({ status }: { status: string }) {
  return (
    <span className={"status-badge status-" + status}>
      {labels[status] || status}
    </span>
  );
}
function ErrorNotice({ text }: { text: string }) {
  return (
    <div className="error-notice" role="alert">
      <AlertCircle size={18} />
      {text}
    </div>
  );
}
function Support({ phone, order }: { phone: string; order?: Order }) {
  if (!phone) return null;
  const text = order
    ? `Olá, equipe Trackio! Gostaria de consultar minha compra ${order.number}${order.tracking_code ? " — código de rastreio " + order.tracking_code : ""}.`
    : "Olá, equipe Trackio! Gostaria de consultar minha entrega. Minha compra: [informe sua compra]. Código de rastreio: [informe o código, se disponível].";
  return (
    <a
      className="support-button"
      href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noreferrer"
    >
      <MessageCircle size={18} /> Falar com a logística{" "}
      <ArrowUpRight size={16} />
    </a>
  );
}
function Login({
  onLogin,
  team,
}: {
  onLogin: (u: User) => void;
  team: boolean;
}) {
  const [email, setEmail] = useState(""),
    [lookupType, setLookupType] = useState("email"),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit() {
    setBusy(true);
    setError("");
    try {
      if (team) {
        onLogin(await api("/api/auth/admin", { email, password }));
        setPassword("");
      } else {
        const r = await api("/api/lookup", { identifier: email, lookupType });
        if (!r.orders.length)
          throw new Error(
            "Compra não encontrada. Confira o dado informado ou tente outra opção. Se acabou de pagar, aguarde a confirmação.",
          );
        onLogin({ admin: false, lookupType, identifier: email });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const emailField = team || lookupType === "email";
  return (
    <main className="access-layout">
      <section className="access-intro">
        <div className="eyebrow">
          <span /> {team ? "OPERAÇÃO TRACKIO" : "DO PAGAMENTO À SUA PORTA"}
        </div>
        <h1>
          {team ? (
            <>
              Cada pedido.
              <br />
              Uma operação
              <br />
              <span>bem cuidada.</span>
            </>
          ) : (
            <>
              Sua compra.
              <br />
              Cada etapa,
              <br />
              <span>bem de perto.</span>
            </>
          )}
        </h1>
        <p>
          {team
            ? "Acompanhe as ordens, confirme os envios e cuide da comunicação com os compradores."
            : "Consulte seu pedido, acompanhe o envio e veja a previsão de chegada. Tudo em um só lugar."}
        </p>
        <div className="route-line">
          <div>
            <Check />
            <span>Confirmado</span>
          </div>
          <i />
          <div>
            <Box />
            <span>Em preparação</span>
          </div>
          <i />
          <div>
            <Truck />
            <span>A caminho</span>
          </div>
          <i />
          <div>
            <PackageCheck />
            <span>Entregue</span>
          </div>
        </div>
        <div className="intro-note">
          <PackageCheck size={17} /> Acompanhe cada etapa da sua entrega.
        </div>
      </section>
      <section className="access-card">
        <div className="card-icon">
          {team ? <ShieldCheck size={26} /> : <PackageCheck size={26} />}
        </div>
        <h2>{team ? "Acesso da equipe" : "Acompanhe sua compra"}</h2>
        <p>
          {team
            ? "Entre com seu e-mail e senha para administrar a operação."
            : "Informe um dos dados da compra para consultar o andamento."}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {!team && (
            <>
              <label htmlFor="lookup-type">
                Como deseja localizar sua compra?
              </label>
              <select
                id="lookup-type"
                className="lookup-select"
                value={lookupType}
                onChange={(e) => {
                  setLookupType(e.target.value);
                  setEmail("");
                  setError("");
                }}
                disabled={busy}
              >
                <option value="email">E-mail da compra</option>
                <option value="cpf">CPF do comprador</option>
                <option value="phone">Telefone da compra</option>
                <option value="order">Ordem de compra Trackio</option>
                <option value="tracking">Código de rastreio</option>
              </select>
            </>
          )}
          <label htmlFor="email">
            {emailField
              ? "Seu e-mail"
              : lookupType === "tracking"
                ? "Código de rastreio"
                : lookupType === "order"
                  ? "Número da ordem"
                  : lookupType === "cpf"
                    ? "CPF do comprador"
                    : "Telefone com DDD"}
          </label>
          <div className="input-wrap">
            <Search size={19} />
            <Input
              id="email"
              type={
                emailField ? "email" : lookupType === "phone" ? "tel" : "text"
              }
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={
                emailField
                  ? "voce@exemplo.com"
                  : lookupType === "phone"
                    ? "(85) 99999-9999"
                    : lookupType === "cpf"
                      ? "000.000.000-00"
                      : lookupType === "order"
                        ? "TIO-…"
                        : "TRK-…"
              }
              required
              maxLength={254}
              autoComplete={
                emailField ? "email" : lookupType === "phone" ? "tel" : "off"
              }
              disabled={busy}
            />
          </div>
          {team && (
            <>
              <label htmlFor="password">Senha</label>
              <div className="input-wrap">
                <LockKeyhole size={19} />
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  disabled={busy}
                />
              </div>
            </>
          )}
          {error && <ErrorNotice text={error} />}
          <Button type="submit" className="primary-button" disabled={busy}>
            {busy ? (
              <Loader2 className="animate-spin" size={18} />
            ) : (
              <>
                {team ? "Acessar painel" : "Consultar minha compra"}
                <ArrowRight size={18} />
              </>
            )}
          </Button>
        </form>
        <div className="access-help">
          <PackageCheck size={16} />
          <p>
            {team
              ? "Acesso exclusivo da equipe de logística."
              : "Consulta direta, sem senha ou código por e-mail."}
          </p>
        </div>
        <div className="card-bottom">
          {team
            ? "Use as credenciais fornecidas para a equipe."
            : "Acabou de comprar? A confirmação pode levar alguns instantes para aparecer."}
        </div>
      </section>
    </main>
  );
}
function OrderDetails({ o, phone }: { o: Order; phone: string }) {
  const stages = ["preparing", "in_transit", "out_for_delivery", "delivered"];
  const active = stages.indexOf(o.status);
  return (
    <article className="order-card">
      <div className="order-top">
        <div>
          <span className="small-label">ORDEM DE COMPRA</span>
          <h2>{o.number}</h2>
        </div>
        <Badge status={o.status} />
      </div>
      <div className="product-row">
        <div className="product-icon">
          <Box size={26} />
        </div>
        <div>
          {o.store_name && <span className="small-label">{o.store_name}</span>}
          <span className="small-label">PRODUTO</span>
          <h3>{o.product}</h3>
          {o.buyer_name && (
            <p>
              Comprador: <strong>{o.buyer_name}</strong>
            </p>
          )}
          {o.email && <p className="buyer-contact">E-mail: {o.email}</p>}
          {o.phone && <p className="buyer-contact">Telefone: {o.phone}</p>}
          <p>Pagamento confirmado em {date(o.paid_at)}</p>
        </div>
      </div>
      <div className="delivery-summary">
        <CalendarDays size={26} />
        <div>
          <span>
            {o.status === "delivered"
              ? "Entrega confirmada"
              : "Previsão de entrega"}
          </span>
          <strong>{shortDate(o.delivered_at || o.due_at)}</strong>
          <p>
            {o.status === "delivered"
              ? date(o.delivered_at!)
              : "Até cinco dias úteis a partir do pagamento confirmado."}
          </p>
        </div>
        {o.status === "delivered" && (
          <CheckCircle2 className="delivery-check" size={32} />
        )}
      </div>
      <div className="order-stages">
        {stages.map((s, i) => (
          <div key={s} className={i <= active ? "reached" : ""}>
            <span>{i < active ? <Check size={16} /> : i + 1}</span>
            <p>{labels[s]}</p>
          </div>
        ))}
      </div>
      {o.status === "attention" && (
        <ErrorNotice text="O prazo previsto foi alcançado. A equipe está verificando a conclusão da sua entrega." />
      )}
      {o.status === "cancelled" && (
        <ErrorNotice text="Esta ordem foi cancelada. Os avisos de envio foram interrompidos." />
      )}
      <div className="tracking-box">
        <div>
          <span className="small-label">CÓDIGO DE ACOMPANHAMENTO</span>
          {o.tracking_code ? (
            <strong>{o.tracking_code}</strong>
          ) : (
            <p>Disponível após a confirmação do envio.</p>
          )}
        </div>
        {o.tracking_code ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Copiar código"
            onClick={() =>
              navigator.clipboard
                .writeText(o.tracking_code!)
                .then(() => toast.success("Código copiado"))
                .catch(() => toast.error("Não foi possível copiar"))
            }
          >
            <Copy size={18} />
          </Button>
        ) : (
          <LockKeyhole size={20} />
        )}
      </div>
      {!o.tracking_code && o.status === "preparing" && (
        <p className="small-note">
          O código será liberado automaticamente às 8h do próximo dia útil: {date(o.dispatch_after)}.
        </p>
      )}
      <div className="timeline">
        <h3>Histórico do pedido</h3>
        {o.events?.map((e, i) => (
          <div className="timeline-event" key={i}>
            <span className={i === 0 ? "current" : ""} />
            <div>
              <strong>{e.description}</strong>
              <p>{date(e.at)}</p>
            </div>
          </div>
        ))}
      </div>
      <Support phone={phone} order={o} />
    </article>
  );
}
type ChatMessage = { from: "assistant" | "buyer"; text: string };
function PurchaseChat({ user, orders }: { user: User; orders: Order[] }) {
  const [selected, setSelected] = useState(""),
    [question, setQuestion] = useState(""),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(false),
    [messages, setMessages] = useState<ChatMessage[]>([
      {
        from: "assistant",
        text: "Olá! Posso tirar dúvidas sobre o status, rastreio, envio e prazo da sua compra.",
      },
    ]);
  const orderNumber = selected || orders[0]?.number || "";
  async function ask(text = question) {
    const clean = text.trim();
    if (!clean || !orderNumber || busy) return;
    setMessages((items) => [...items, { from: "buyer", text: clean }]);
    setQuestion("");
    setBusy(true);
    try {
      const r = await api("/api/chat", {
        lookupType: user.lookupType,
        identifier: user.identifier,
        orderNumber,
        question: clean,
      });
      setMessages((items) => [...items, { from: "assistant", text: r.answer }]);
    } catch (e) {
      setMessages((items) => [
        ...items,
        { from: "assistant", text: (e as Error).message },
      ]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <aside className="purchase-chat" aria-label="Dúvidas sobre sua compra">
      <button
        className="chat-launcher"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="trackio-support-chat"
      >
        <MessageCircle size={19} /> <span>Tirar dúvida</span>
      </button>
      {open && (
        <section
          className="chat-panel"
          id="trackio-support-chat"
          role="dialog"
          aria-label="Atendimento Trackio"
        >
          <div className="chat-heading">
            <div className="chat-icon">
              <MessageCircle size={20} />
            </div>
            <div>
              <h2>Tire dúvidas sobre sua encomenda</h2>
              <p>
                As respostas usam somente as informações registradas no seu
                pedido.
              </p>
            </div>
            <button
              className="chat-close"
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar chat"
            >
              <X size={18} />
            </button>
          </div>
          {orders.length > 1 && (
            <label className="chat-order">
              Pedido consultado
              <select
                value={orderNumber}
                onChange={(e) => setSelected(e.target.value)}
              >
                {orders.map((order) => (
                  <option key={order.number} value={order.number}>
                    {order.number} · {order.product}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="chat-messages" aria-live="polite">
            {messages.map((message, index) => (
              <p className={`chat-bubble ${message.from}`} key={index}>
                {message.text}
              </p>
            ))}
            {busy && (
              <p className="chat-bubble assistant">Consultando seu pedido…</p>
            )}
          </div>
          <div className="chat-suggestions">
            {[
              "Onde está meu pedido?",
              "Qual é o código de rastreio?",
              "Qual a previsão de entrega?",
              "Não recebi o e-mail",
            ].map((item) => (
              <button
                type="button"
                key={item}
                onClick={() => ask(item)}
                disabled={busy}
              >
                {item}
              </button>
            ))}
          </div>
          <form
            className="chat-form"
            onSubmit={(event) => {
              event.preventDefault();
              ask();
            }}
          >
            <Input
              aria-label="Escreva sua dúvida"
              value={question}
              maxLength={600}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Escreva sua dúvida sobre esta compra"
              disabled={busy}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Enviar dúvida"
              disabled={busy || !question.trim()}
            >
              <Send size={17} />
            </Button>
          </form>
        </section>
      )}
    </aside>
  );
}
function GuestChat() {
  const [open, setOpen] = useState(false);
  return (
    <aside className="purchase-chat guest-chat" aria-label="Ajuda Trackio">
      <button
        className="chat-launcher"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="trackio-guest-chat"
      >
        <MessageCircle size={19} />
        <span>Precisa de ajuda?</span>
      </button>
      {open && (
        <section
          className="chat-panel"
          id="trackio-guest-chat"
          role="dialog"
          aria-label="Ajuda para acompanhar uma compra"
        >
          <div className="chat-heading">
            <div className="chat-icon">
              <MessageCircle size={20} />
            </div>
            <div>
              <h2>Como acompanhar sua compra</h2>
              <p>
                Informe e-mail, telefone, CPF, ordem Trackio ou código de
                rastreio para ver os dados do pedido.
              </p>
            </div>
            <button
              className="chat-close"
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar chat"
            >
              <X size={18} />
            </button>
          </div>
          <div className="guest-chat-message">
            <strong>Não recebeu o e-mail?</strong>
            <p>
              A consulta funciona diretamente por esta página, sem senha nem
              código enviado por e-mail.
            </p>
          </div>
        </section>
      )}
    </aside>
  );
}
function Customer({ user, phone }: { user: User; phone: string }) {
  const [orders, setOrders] = useState<Order[] | null>(null),
    [error, setError] = useState(""),
    [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    setRefreshing(true);
    try {
      const r = await api("/api/lookup", {
        lookupType: user.lookupType,
        identifier: user.identifier,
      });
      setOrders(r.orders);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 20000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const context = (document as any).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    try {
      Promise.resolve(
        context.registerTool(
          {
            name: "consultar_meus_pedidos_trackio",
            title: "Consultar meus pedidos Trackio",
            description:
              "Atualiza o status das compras correspondentes à consulta atual. Não altera pedidos.",
            inputSchema: {
              type: "object",
              properties: {},
              additionalProperties: false,
            },
            annotations: { readOnlyHint: true, untrustedContentHint: true },
            async execute(input: any) {
              if (!input || Object.keys(input).length)
                throw new Error("Nenhum parâmetro é aceito");
              const r = await api("/api/lookup", {
                lookupType: user.lookupType,
                identifier: user.identifier,
              });
              setOrders(r.orders);
              return r;
            },
          },
          { signal: lifecycle.signal },
        ),
      ).catch(() => {});
    } catch {}
    return () => lifecycle.abort();
  }, []);
  return (
    <main className="dashboard customer-dashboard">
      <div className="page-heading">
        <div>
          <div className="eyebrow">SEU PAINEL TRACKIO</div>
          <h1>Minhas compras</h1>
          <p>Do primeiro passo até a entrega.</p>
        </div>
        <Button variant="outline" onClick={refresh} disabled={refreshing}>
          <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />{" "}
          Atualizar
        </Button>
      </div>
      {error && <ErrorNotice text={error} />}
      <div className="customer-grid">
        <div>
          {orders === null && !error ? (
            <>
              <Skeleton className="h-44 mb-4" />
              <Skeleton className="h-72" />
            </>
          ) : orders?.length ? (
            <>
              {orders.map((o) => (
                <OrderDetails o={o} key={o.id} phone={phone} />
              ))}
            </>
          ) : (
            <div className="empty-card">
              <div className="card-icon">
                <Clock size={27} />
              </div>
              <h2>Aguardando sua compra</h2>
              <p>
                Assim que a Zuck Pay confirmar o pagamento, sua ordem aparecerá
                aqui. Verificamos automaticamente a cada 20 segundos.
              </p>
              <p>
                Confira os dados da consulta ou tente outro identificador da
                compra.
              </p>
              <Button variant="outline" onClick={refresh} disabled={refreshing}>
                Verificar novamente
              </Button>
            </div>
          )}
          {orders?.length ? <PurchaseChat user={user} orders={orders} /> : null}
        </div>
        <aside className="customer-aside">
          <div className="aside-card">
            <Mail size={22} />
            <h3>Você também recebe por e-mail</h3>
            <p>
              A confirmação da compra, o código de acompanhamento e as
              atualizações chegam no seu e-mail.
            </p>
          </div>
          <div className="aside-card subtle">
            <ShieldCheck size={22} />
            <h3>Consulta de andamento</h3>
            <p>
              Aqui você acompanha as etapas e a previsão de entrega. Os dados
              exibidos são os informados na compra. Se encontrar alguma
              divergência, procure o atendimento da loja.
            </p>
          </div>
          <Support phone={phone} />
        </aside>
      </div>
    </main>
  );
}
function DemoOrders() {
  const [busy, setBusy] = useState(false),
    [result, setResult] = useState<any>(null),
    [error, setError] = useState("");
  async function create() {
    setBusy(true);
    setError("");
    try {
      setResult(await api("/api/admin/demo-orders", {}));
      toast.success("Pedidos de demonstração prontos para consulta");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="demo-orders">
      <h2>Dados de demonstração</h2>
      <p>
        Cria três pedidos fictícios — preparação, em trânsito e entregue — sem
        enviar e-mails ou chamar a Zuck Pay.
      </p>
      <Button variant="outline" onClick={create} disabled={busy}>
        {busy ? "Criando…" : "Gerar pedidos fictícios"}
      </Button>
      {error && <ErrorNotice text={error} />}{" "}
      {result && (
        <div className="demo-result">
          <strong>Use este e-mail na página inicial:</strong>
          <code>{result.email}</code>
          <span>
            Foram criados ou recuperados {result.orders.length} pedidos de
            demonstração.
          </span>
        </div>
      )}
    </div>
  );
}
function CatalogManager() {
  const [catalog, setCatalog] = useState<any>({ stores: [], products: [] });
  const [form, setForm] = useState({ storeId: "", storeSlug: "", storeName: "", productCode: "", productName: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { api("/api/admin/catalog").then(setCatalog).catch(() => {}); }, []);
  function change(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  async function save() {
    setBusy(true);
    try {
      await api("/api/admin/catalog", form);
      setCatalog(await api("/api/admin/catalog"));
      setForm({ storeId: "", storeSlug: "", storeName: "", productCode: "", productName: "" });
      toast.success("Loja e produto cadastrados");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="section-gap catalog-manager">
      <h2>Catálogo de lojas</h2>
      <p>Cadastre cada código enviado pelo gateway uma única vez. O Trackio usa essa regra para selecionar a loja e o nome exibido ao comprador.</p>
      <label htmlFor="catalog-store-name">Nome interno da loja</label>
      <Input id="catalog-store-name" value={form.storeName} onChange={(e) => change("storeName", e.target.value)} placeholder="Ex.: Escova Modeladora" />
      <label htmlFor="catalog-store-id">ID e slug da loja</label>
      <div className="catalog-fields">
        <Input id="catalog-store-id" value={form.storeId} onChange={(e) => change("storeId", e.target.value.toLowerCase())} placeholder="escova-modeladora" />
        <Input value={form.storeSlug} onChange={(e) => change("storeSlug", e.target.value.toLowerCase())} placeholder="escova-modeladora" aria-label="Slug da loja" />
      </div>
      <label htmlFor="catalog-code">Código e nome completo do produto</label>
      <div className="catalog-fields">
        <Input id="catalog-code" value={form.productCode} onChange={(e) => change("productCode", e.target.value.toUpperCase())} placeholder="EM" />
        <Input value={form.productName} onChange={(e) => change("productName", e.target.value)} placeholder="Nome que aparece nos e-mails" aria-label="Nome completo do produto" />
      </div>
      <Button className="mt-4" onClick={save} disabled={busy || Object.values(form).some((value) => !value.trim())}>{busy ? "Cadastrando…" : "Cadastrar loja e produto"}</Button>
      {!!catalog.products?.length && <div className="catalog-list">{catalog.products.map((item: any) => <span key={item.source_code}><strong>{item.source_code}</strong> · {item.store_name} — {item.product_name}</span>)}</div>}
    </div>
  );
}
function AccountManager() {
  const [form, setForm] = useState({ email: "", password: "", storeId: "", storeSlug: "", storeName: "" });
  const [busy, setBusy] = useState(false);
  function change(key: keyof typeof form, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  async function create() {
    setBusy(true);
    try {
      await api("/api/admin/users", form);
      setForm({ email: "", password: "", storeId: "", storeSlug: "", storeName: "" });
      toast.success("Conta e loja criadas");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="section-gap catalog-manager">
    <h2>Nova conta de loja</h2>
    <p>O usuário terá acesso somente à loja vinculada abaixo.</p>
    <label htmlFor="account-email">E-mail da conta</label>
    <Input id="account-email" type="email" value={form.email} onChange={(e) => change("email", e.target.value.toLowerCase())} placeholder="cliente@exemplo.com" />
    <label htmlFor="account-password">Senha inicial</label>
    <Input id="account-password" type="password" value={form.password} onChange={(e) => change("password", e.target.value)} placeholder="Mínimo de 8 caracteres" />
    <label htmlFor="account-store-name">Loja vinculada</label>
    <Input id="account-store-name" value={form.storeName} onChange={(e) => change("storeName", e.target.value)} placeholder="Nome exibido da loja" />
    <label htmlFor="account-store-id">ID e slug da loja</label>
    <div className="catalog-fields"><Input id="account-store-id" value={form.storeId} onChange={(e) => change("storeId", e.target.value.toLowerCase())} placeholder="loja-exemplo" /><Input value={form.storeSlug} onChange={(e) => change("storeSlug", e.target.value.toLowerCase())} placeholder="loja-exemplo" aria-label="Slug da conta" /></div>
    <Button className="mt-4" onClick={create} disabled={busy || Object.values(form).some((value) => !value.trim())}>{busy ? "Criando…" : "Criar conta"}</Button>
  </div>;
}
function Settings() {
  const [cfg, setCfg] = useState<any>(null),
    [phone, setPhone] = useState("");
    [holidays, setHolidays] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [previewRecipient, setPreviewRecipient] = useState(""),
    [previewBusy, setPreviewBusy] = useState(false);
  useEffect(() => {
    api("/api/admin/settings")
      .then((r) => {
        setCfg(r);
        setPhone(r.whatsapp);
        setHolidays(r.holidays.join("\n"));
      })
      .catch((e) => setError(e.message));
  }, []);
  async function save() {
    setBusy(true);
    setError("");
    try {
      await api("/api/admin/settings", {
        whatsapp: phone,
        holidays: holidays.split(/\s+/).filter(Boolean),
      });
      toast.success("Configurações salvas");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function sendPreview() {
    setPreviewBusy(true);
    setError("");
    try {
      await api("/api/admin/email-preview", { recipient: previewRecipient });
      toast.success(`Prévia enviada para ${previewRecipient}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPreviewBusy(false);
    }
  }
  return (
    <section className="settings-grid">
      {error && <ErrorNotice text={error} />}
      <div className="panel-card">
        <h2>Atendimento</h2>
        <p>
          O botão de WhatsApp aparece para compradores somente quando houver um
          número cadastrado.
        </p>
        <label htmlFor="support-phone">WhatsApp da logística</label>
        <Input
          id="support-phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="55 + DDD + número"
        />
        <span className="small-note">
          Deixe vazio para manter o WhatsApp desativado.
        </span>
        <h2 className="section-gap">Calendário da operação</h2>
        <p>
          Segunda a sexta, excluindo feriados nacionais fixos. Horário de
          Brasília. Novas regras se aplicam às próximas compras.
        </p>
        <label htmlFor="holidays">Outros feriados e dias sem operação</label>
        <textarea
          id="holidays"
          rows={5}
          value={holidays}
          onChange={(e) => setHolidays(e.target.value)}
          placeholder="Uma data por linha: AAAA-MM-DD"
        />
        <Button className="mt-5" onClick={save} disabled={busy || !cfg}>
          {busy ? "Salvando…" : "Salvar configurações"}
        </Button>
        <CatalogManager />
        <AccountManager />
      </div>
      <div className="panel-card">
        <h2>Conexões</h2>
        {cfg ? (
          Object.entries({
            email: "Envio por e-mail",
            webhook: "Zuck Pay",
            clownpay: "ClownPay",
            bravopay: "BravoPay",
            access: "Acesso dos compradores",
            scheduler: "Chave do agendador",
          }).map(([k, v]) => (
            <div className="integration-row" key={k}>
              <span>{v}</span>
              <span
                className={
                  cfg.integrations[k] ? "connection-ok" : "connection-pending"
                }
              >
                {cfg.integrations[k] ? "Configurado" : "Pendente"}
              </span>
            </div>
          ))
        ) : (
          <Skeleton className="h-28" />
        )}
        <p className="small-note">
          A chave do agendador permite executar a fila. A rotina precisa ser
          conectada para processar os horários automaticamente.
        </p>
        <label className="mt-6">Endereço para receber notificações</label>
        <code className="code-block">
          {cfg?.origin || "http://127.0.0.1:8080"}/api/webhooks/zuckpay
        </code>
        <p className="small-note">
          Ative a assinatura HMAC na Zuck Pay. Chaves de integração ficam
          protegidas no servidor.
        </p>
        {cfg?.clownpayEndpoints?.length > 0 && (
          <>
            <label className="mt-6">Postback da ClownPay</label>
            {cfg.clownpayEndpoints.map((endpoint: any) => (
              <div key={endpoint.slug} className="mb-3">
                <span className="small-note">{endpoint.name}</span>
                <code className="code-block">{endpoint.url}</code>
              </div>
            ))}
            <p className="small-note">
              Cole o endereço da loja correspondente na ClownPay e selecione
              o evento <strong>approved</strong>. O endereço já contém uma
              chave exclusiva e mantém a Zuck Pay funcionando em paralelo.
            </p>
          </>
        )}
        {cfg?.bravopayEndpoints?.length > 0 && (
          <>
            <label className="mt-6">Webhook da BravoPay</label>
            {cfg.bravopayEndpoints.map((endpoint: any) => (
              <div key={endpoint.slug} className="mb-3">
                <span className="small-note">{endpoint.name}</span>
                <code className="code-block">{endpoint.url}</code>
              </div>
            ))}
            <p className="small-note">
              Na BravoPay, selecione somente <strong>transaction.paid</strong>.
              No metadata da transação, envie <code>product_code</code> com o
              código cadastrado no Trackio, como <code>PN</code>.
            </p>
          </>
        )}
        <div className="section-gap">
          <h2>Prévia de e-mail</h2>
          <p>Envia uma mensagem de teste com o remetente configurado. Não cria pedido nem cobrança.</p>
          <label htmlFor="email-preview-recipient">Enviar prévia para</label>
          <Input id="email-preview-recipient" type="email" value={previewRecipient} onChange={(e) => setPreviewRecipient(e.target.value)} placeholder="seu@email.com" />
          <Button className="mt-4" onClick={sendPreview} disabled={previewBusy || !previewRecipient.trim()}>{previewBusy ? "Enviando…" : "Enviar prévia de teste"}</Button>
        </div>
        <DemoOrders />
      </div>
    </section>
  );
}
const buyerTagLabel: Record<string, string> = {
  purchased: "Compra aprovada",
  payment_pending: "Checkout pendente",
  payment_review: "Pagamento em conferência",
  other_checkout_pending: "Outra tentativa sem pagamento",
  email_failed: "E-mail com falha",
};
const emailStatusLabel: Record<string, string> = {
  checkout_started: "Checkout criado",
  checkout_recovery: "Lembrete de pagamento",
  confirmed: "Pedido confirmado",
  payment_confirmed: "Pagamento aprovado",
  shipped: "Pedido enviado",
  out_for_delivery: "Pedido enviado",
  delivered: "Entrega confirmada",
  attention: "Entrega em atenção",
  cancelled: "Compra cancelada",
};
function Admin({ user }: { user: User }) {
  const previewStore = user.master ? new URLSearchParams(window.location.search).get("viewStore") || "" : "";
  const masterView = user.master && !previewStore;
  const [orders, setOrders] = useState<Order[]>([]),
    [stats, setStats] = useState<any[]>([]),
    [stores, setStores] = useState<any[]>([]),
    [accounts, setAccounts] = useState<any[]>([]),
    [buyerGroups, setBuyerGroups] = useState<any[]>([]),
    [q, setQ] = useState(""),
    [messageQuery, setMessageQuery] = useState(""),
    [store, setStore] = useState(""),
    [page, setPage] = useState(0),
    [busy, setBusy] = useState(false),
    [readingMessage, setReadingMessage] = useState(false),
    [selectedMessage, setSelectedMessage] = useState<any | null>(null),
    [selectedBuyerKey, setSelectedBuyerKey] = useState(""),
    [activeTab, setActiveTab] = useState(() => {
      const tabFromUrl = window.location.hash.slice(1);
      if (["orders", "emails", "settings", "accounts"].includes(tabFromUrl)) return tabFromUrl;
      try {
        return window.sessionStorage.getItem("trackio_admin_tab") || "orders";
      } catch {
        return "orders";
      }
    }),
    [error, setError] = useState(""),
    [action, setAction] = useState<{
      order?: Order;
      status?: string;
      message?: any;
      recoveryBatch?: boolean;
    } | null>(null);
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const scopedStore = previewStore || store;
      const [a, b, users] = await Promise.all([
        api(`/api/admin/overview?q=${encodeURIComponent(q)}&store=${encodeURIComponent(scopedStore)}&page=${page}`),
        api(`/api/admin/messages?q=${encodeURIComponent(messageQuery)}&store=${encodeURIComponent(scopedStore)}`),
        masterView ? api("/api/admin/users") : Promise.resolve({ users: [] }),
      ]);
      setOrders(a.orders);
      setStats(a.stats);
      setStores(a.stores || []);
      setBuyerGroups(b.buyers || []);
      setAccounts(users.users || []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    refresh();
  }, [page, store, previewStore]);
  useEffect(() => {
    if (!masterView && ["settings", "accounts"].includes(activeTab)) selectTab("orders");
  }, [masterView]);
  async function readMessage(message: any) {
    setSelectedMessage(message);
    setReadingMessage(true);
    try {
      const result = await api(`/api/admin/messages/${encodeURIComponent(message.id)}`);
      setSelectedMessage(result.message);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setReadingMessage(false);
    }
  }
  async function openBuyer(buyer: any) {
    setSelectedBuyerKey(buyer.key);
    await readMessage(buyer.latest);
  }
  const selectedBuyer = buyerGroups.find((buyer) => buyer.key === selectedBuyerKey);
  async function confirm() {
    if (!action) return;
    setBusy(true);
    try {
      if (action.recoveryBatch) {
        const result = await api("/api/admin/checkout-recovery", {});
        toast.success(result.accepted ? `${result.accepted} segundo(s) lembrete(s) aceito(s) pelo provedor` : "Nenhum checkout elegível hoje");
      } else if (action.message) {
        await api("/api/admin/retry", { id: action.message.id });
        toast.success("Reenvio agendado");
      } else {
        await api("/api/admin/transition", {
          orderId: action.order!.id,
          status: action.status,
        });
        toast.success("Pedido atualizado");
      }
      setAction(null);
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const count = (s: string) => stats.find((x) => x.status === s)?.count || 0;
  const emailFailures = buyerGroups.flatMap((buyer) => buyer.messages || []).filter((message) => message.status === "failed");
  const emailRetries = buyerGroups.flatMap((buyer) => buyer.messages || []).filter((message) => (message.status === "pending" || message.status === "sending") && !!message.last_error);
  const previewName = stores.find((item) => item.slug === previewStore)?.name || "Loja";
  function previewAccount(account: any) { window.location.assign(`/admin?viewStore=${encodeURIComponent(account.store_slug)}#orders`); }
  function leavePreview() { window.location.assign("/admin#accounts"); }
  function selectTab(value: string) {
    setActiveTab(value);
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}#${value}`,
    );
    try {
      window.sessionStorage.setItem("trackio_admin_tab", value);
    } catch {
      // The URL still preserves the selected tab in privacy-restricted browsers.
    }
  }
  return (
    <main className="dashboard admin-dashboard">
      <div className="page-heading">
        <div>
          <div className="eyebrow">{masterView ? "OPERAÇÃO TRACKIO" : "SUA OPERAÇÃO"}</div>
          <h1>{masterView ? "Visão das entregas" : previewStore ? previewName : stores.length === 1 ? stores[0].name : "Suas lojas"}</h1>
          <p>{masterView ? "Pedidos, envios e comunicação em um só lugar." : previewStore ? "Visualização do painel da loja." : "Pedidos e envios da sua loja no Trackio."}</p>
        </div>
        <div className="flex gap-2">{previewStore && <Button variant="outline" onClick={leavePreview}>Voltar à visão geral</Button>}<Button variant="outline" onClick={refresh} disabled={busy}><RefreshCw size={16} className={busy ? "animate-spin" : ""} /> Atualizar</Button></div>
      </div>
      <div className="stats-grid">
        {[
          { title: "Em preparação", n: count("preparing"), icon: Box },
          {
            title: "A caminho",
            n: count("in_transit") + count("out_for_delivery"),
            icon: Truck,
          },
          { title: "Entregues", n: count("delivered"), icon: PackageCheck },
          {
            title: "Precisam de atenção",
            n: count("attention"),
            icon: AlertCircle,
          },
        ].map((x) => (
          <div className="stat-card" key={x.title}>
            <x.icon size={21} />
            <strong>{x.n}</strong>
            <span>{x.title}</span>
          </div>
        ))}
      </div>
      {error && <ErrorNotice text={error} />}
      <Tabs value={activeTab} onValueChange={selectTab}>
        <TabsList className="operation-tabs">
          <TabsTrigger value="orders">
            <Box size={16} /> Pedidos
          </TabsTrigger>
          <TabsTrigger value="emails"><Mail size={16} /> E-mails</TabsTrigger>
          {masterView && <TabsTrigger value="accounts"><ShieldCheck size={16} /> Usuários</TabsTrigger>}
          {masterView && <TabsTrigger value="settings"><Settings2 size={16} /> Configurações</TabsTrigger>}
        </TabsList>
        <TabsContent value="orders">
          <section className="panel-card table-panel">
            <div className="table-toolbar">
              <h2>Ordens de compra</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (page) setPage(0);
                  else refresh();
                }}
                className="search-form"
              >
                <Input
                  aria-label="Buscar pedidos"
                  placeholder="Nome, produto, e-mail, ordem ou código"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                <Button variant="outline" type="submit" aria-label="Buscar">
                  <Search size={18} />
                </Button>
              </form>
              {!previewStore && <select
                className="store-filter"
                aria-label="Filtrar por loja"
                value={store}
                onChange={(e) => {
                  setPage(0);
                  setStore(e.target.value);
                }}
              >
                <option value="">Todas as lojas</option>
                {stores.map((item) => (
                  <option key={item.id} value={item.slug}>{item.name}</option>
                ))}
              </select>}
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ordem / produto</TableHead>
                  <TableHead>Comprador</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Previsão</TableHead>
                  <TableHead>Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>
                      <strong>{o.number}</strong>
                      <span className="table-sub">{o.product}</span>
                      {o.store_name && <span className="table-sub">{o.store_name}</span>}
                    </TableCell>
                    <TableCell>
                      {o.name}
                      <span className="table-sub">{o.email}</span>
                    </TableCell>
                    <TableCell>
                      <Badge status={o.status} />
                    </TableCell>
                    <TableCell>{date(o.due_at)}</TableCell>
                    <TableCell>
                      <div className="order-actions">
                        {masterView && o.shipped_at &&
                          !["delivered", "cancelled"].includes(o.status) && (
                            <Button
                              size="sm"
                              onClick={() =>
                                setAction({ order: o, status: "delivered" })
                              }
                            >
                              Confirmar entrega
                            </Button>
                          )}
                        {masterView && !["delivered", "cancelled"].includes(o.status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setAction({ order: o, status: "cancelled" })
                            }
                          >
                            Cancelar
                          </Button>
                        )}
                      </div>
                      {o.tracking_code && (
                        <span className="table-sub mono">
                          {o.tracking_code}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {!orders.length && (
                  <TableRow>
                    <TableCell colSpan={5} className="empty-table">
                      {busy
                        ? "Carregando pedidos…"
                        : "Nenhum pedido encontrado. As compras confirmadas aparecerão aqui."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <div className="pagination">
              <Button
                variant="outline"
                disabled={!page || busy}
                onClick={() => setPage(page - 1)}
              >
                <ArrowLeft size={16} /> Anterior
              </Button>
              <span>Página {page + 1}</span>
              <Button
                variant="outline"
                disabled={orders.length < 50 || busy}
                onClick={() => setPage(page + 1)}
              >
                Próxima <ChevronRight size={16} />
              </Button>
            </div>
          </section>
        </TabsContent>
        <TabsContent value="emails">
          <section className="panel-card email-center">
            <div className="table-toolbar">
              <div>
                <h2>Central de e-mails</h2>
                <p className="small-note">
                  Consulte a comunicação por comprador, leia a mensagem e acompanhe cada disparo.
                </p>
              </div>
              {masterView && <Button variant="outline" size="sm" onClick={() => setAction({ recoveryBatch: true })} disabled={busy}>
                Enviar 2º lembrete de hoje
              </Button>}
              <form
                className="search-form email-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSelectedMessage(null);
                  refresh();
                }}
              >
                <Input
                  aria-label="Buscar e-mails por comprador"
                  placeholder="Comprador, e-mail, ordem ou assunto"
                  value={messageQuery}
                  onChange={(e) => setMessageQuery(e.target.value)}
                />
                <Button variant="outline" type="submit" aria-label="Buscar e-mails">
                  <Search size={18} />
                </Button>
              </form>
            </div>
            {!!(emailFailures.length || emailRetries.length) && <ErrorNotice text={`${emailFailures.length ? `${emailFailures.length} e-mail${emailFailures.length === 1 ? "" : "s"} não foi${emailFailures.length === 1 ? "" : "ram"} aceito${emailFailures.length === 1 ? "" : "s"} pelo provedor.` : ""}${emailFailures.length && emailRetries.length ? " " : ""}${emailRetries.length ? `${emailRetries.length} envio${emailRetries.length === 1 ? " está" : "s estão"} sendo tentado novamente.` : ""} Abra o comprador marcado com “E-mail com falha” para ver o motivo e reenviar.`} />}
            <section className="email-flow" aria-label="Fluxo automático de e-mails">
              <div className="email-flow-heading">
                <div>
                  <span className="small-label">ROTEIRO DA AUTOMAÇÃO</span>
                  <h3>O que deve sair em cada momento</h3>
                </div>
                <span>Horário de Brasília</span>
              </div>
              <div className="email-flow-grid">
                <article className="email-flow-step">
                  <span className="email-flow-time">Na hora</span>
                  <strong>PIX ou checkout criado</strong>
                  <p>E-mail: <b>Finalize o pagamento</b></p>
                </article>
                <article className="email-flow-step">
                  <span className="email-flow-time">Se o pagamento for aprovado</span>
                  <strong>Pedido confirmado</strong>
                  <p>Enviado imediatamente ao comprador.</p>
                </article>
                <article className="email-flow-step">
                  <span className="email-flow-time">10 minutos depois</span>
                  <strong>Pagamento aprovado</strong>
                  <p>Confirma a preparação e o próximo envio.</p>
                </article>
                <article className="email-flow-step conditional">
                  <span className="email-flow-time">Se continuar sem pagar · 2 horas</span>
                  <strong>Lembrete de pagamento</strong>
                  <p>Reenvia o acesso para finalizar a compra.</p>
                </article>
                <article className="email-flow-step shipping">
                  <span className="email-flow-time">Próximo dia útil · 08:00</span>
                  <strong>Pedido enviado</strong>
                  <p>Libera o rastreio e informa a saída para entrega.</p>
                </article>
              </div>
              <p className="email-flow-note">O lembrete de pagamento só é enviado quando não existe confirmação de pagamento para aquele checkout.</p>
            </section>
            <div className="email-workspace">
              <div className="email-list" aria-label="Compradores com e-mails">
                {buyerGroups.map((buyer) => (
                  <button
                    key={buyer.key}
                    className={`email-list-item ${selectedBuyerKey === buyer.key ? "selected" : ""}`}
                    onClick={() => openBuyer(buyer)}
                  >
                    <div className="email-list-topline">
                      <strong>{buyer.name || "Comprador"}</strong>
                      <span>{messageTime(buyer.latest)}</span>
                    </div>
                    <span className="email-list-address">{buyer.email}</span>
                    <div className="email-list-meta">
                      <Badge status={buyer.latest.status} />
                      <span>{emailStatusLabel[buyer.latest.kind] || buyer.latest.kind}</span>
                      <span>{buyer.messages.length} e-mail{buyer.messages.length === 1 ? "" : "s"}</span>
                    </div>
                    {!!buyer.tags?.length && (
                      <div className="buyer-tags" aria-label="Situação comercial">
                        {buyer.tags.map((tag: string) => <span className={`buyer-tag ${tag}`} key={tag}>{buyerTagLabel[tag]}</span>)}
                      </div>
                    )}
                  </button>
                ))}
                {!buyerGroups.length && (
                  <div className="empty-table">Nenhum comprador encontrado para esta busca.</div>
                )}
              </div>
              <aside className="email-reader" aria-live="polite">
                {!selectedBuyer && !readingMessage && (
                  <div className="email-reader-empty">
                    <Mail size={25} />
                    <h3>Selecione um comprador</h3>
                    <p>Você verá a sequência de e-mails e o conteúdo de cada disparo.</p>
                  </div>
                )}
                {selectedBuyer && (
                  <>
                    <div className="email-reader-head">
                      <div>
                        <span className="small-label">Comprador</span>
                        <h3>{selectedBuyer.name || "Comprador"}</h3>
                        <p>{selectedBuyer.email}</p>
                        {!!selectedBuyer.tags?.length && <div className="buyer-tags reader-tags">{selectedBuyer.tags.map((tag: string) => <span className={`buyer-tag ${tag}`} key={tag}>{buyerTagLabel[tag]}</span>)}</div>}
                      </div>
                      <div className="email-current-status">
                        <span className="small-label">Status atual</span>
                        <strong>{emailStatusLabel[selectedBuyer.latest.kind] || selectedBuyer.latest.kind}</strong>
                      </div>
                    </div>
                    <div className="email-timeline" aria-label="Linha do tempo dos e-mails">
                      {selectedBuyer.messages.map((message) => (
                        <button
                          key={message.id}
                          className={`email-timeline-item ${selectedMessage?.id === message.id ? "selected" : ""}`}
                          onClick={() => readMessage(message)}
                        >
                          <span>{messageTime(message)}</span>
                          <strong>{emailStatusLabel[message.kind] || message.kind}</strong>
                          <small>{message.subject}</small>
                        </button>
                      ))}
                    </div>
                    {selectedMessage?.last_error && <p className="email-reader-error">{selectedMessage.last_error}</p>}
                    {readingMessage ? (
                      <div className="email-reader-loading"><Loader2 className="animate-spin" size={20} /> Carregando mensagem…</div>
                    ) : selectedMessage?.html ? (
                      <>
                        <div className="email-reader-subject">
                          <span className="small-label">Assunto do e-mail selecionado</span>
                          <strong>{selectedMessage.subject}</strong>
                        </div>
                        <iframe className="email-preview-frame" title={`E-mail para ${selectedMessage.recipient}`} sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={selectedMessage.html.replace(/<html([^>]*)>/i, '<html$1><head><base target="_blank"></head>')} />
                      </>
                    ) : (
                      <div className="email-reader-loading">Selecione um e-mail para ler o conteúdo.</div>
                    )}
                    {masterView && selectedMessage && ["failed", "sent"].includes(selectedMessage.status) && (
                      <Button variant="outline" size="sm" onClick={() => setAction({ message: selectedMessage })}>Reenviar este e-mail</Button>
                    )}
                  </>
                )}
              </aside>
            </div>
          </section>
        </TabsContent>
        <TabsContent value="accounts">
          <section className="panel-card table-panel">
            <div className="table-toolbar"><div><h2>Usuários e lojas</h2><p className="small-note">Abra a mesma visualização operacional disponível para cada conta.</p></div></div>
            <Table><TableHeader><TableRow><TableHead>Usuário</TableHead><TableHead>Loja vinculada</TableHead><TableHead>Perfil</TableHead><TableHead>Ação</TableHead></TableRow></TableHeader><TableBody>
              {accounts.map((account) => <TableRow key={`${account.email}:${account.store_id}`}><TableCell><strong>{account.email}</strong></TableCell><TableCell>{account.store_name || "Sem loja"}<span className="table-sub">{account.store_slug || ""}</span></TableCell><TableCell>{account.role === "owner" ? "Proprietário" : account.role || "Usuário"}</TableCell><TableCell>{account.store_slug && <Button size="sm" variant="outline" onClick={() => previewAccount(account)}>Ver painel</Button>}</TableCell></TableRow>)}
              {!accounts.length && <TableRow><TableCell colSpan={4} className="empty-table">Nenhuma conta de loja cadastrada.</TableCell></TableRow>}
            </TableBody></Table>
          </section>
        </TabsContent>
        <TabsContent value="settings">
          <Settings />
        </TabsContent>
      </Tabs>
      <Dialog
        open={!!action}
        onOpenChange={(open) => !open && !busy && setAction(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {action?.recoveryBatch
                ? "Enviar o segundo lembrete de hoje?"
                : action?.message
                ? "Reenviar e-mail?"
                : action?.status === "in_transit"
                  ? "Confirmar o envio real?"
                  : action?.status === "delivered"
                    ? "Confirmar a entrega realizada?"
                    : action?.status === "cancelled"
                      ? "Cancelar esta ordem?"
                      : "Confirmar saída para entrega?"}
            </DialogTitle>
            <DialogDescription>
              {action?.recoveryBatch
                ? "Somente checkouts criados hoje que seguem sem pagamento receberão esta mensagem. Cada checkout recebe esse segundo lembrete apenas uma vez."
                : action?.message
                ? "Uma nova mensagem será enviada ao comprador. Em caso de falha incerta, confira o provedor antes de reenviar."
                : action?.status === "in_transit"
                  ? `Confirme que a ordem ${action.order?.number} foi enviada. O código será liberado no painel e comunicado por e-mail.`
                  : action?.status === "delivered"
                    ? "Confirme somente após a equipe verificar que o comprador recebeu o pedido. Ele será avisado por e-mail."
                    : action?.status === "cancelled"
                      ? "Os próximos avisos de transporte serão interrompidos. Esta ação não realiza estorno no gateway."
                      : "O comprador receberá uma atualização por e-mail."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setAction(null)}
            >
              Voltar
            </Button>
            <Button disabled={busy} onClick={confirm}>
              {busy ? "Confirmando…" : "Confirmar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
export default function App() {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [phone, setPhone] = useState("");
  const team = /^\/admin\/?$/.test(window.location.pathname);
  useEffect(() => {
    if (team)
      api("/api/me")
        .then((u) => {
          if (u.admin) setUser(u);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    else setLoading(false);
    api("/api/public-config")
      .then((x) => setPhone(x.whatsapp))
      .catch(() => {});
  }, []);
  async function logout() {
    try {
      if (team) await api("/api/auth/logout", {});
      setUser(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div className="site-shell">
      <header className="site-header">
        <Brand />
        <span className="header-caption">ACOMPANHAMENTO DE ENTREGAS</span>
        <nav className="header-nav">
          {team && (
            <a href="/" className="team-link">
              Área do comprador <ArrowUpRight size={16} />
            </a>
          )}
          {user && (
            <button className="logout" onClick={logout}>
              <LogOut size={16} /> {team ? "Sair" : "Nova consulta"}
            </button>
          )}
        </nav>
      </header>
      {loading ? (
        <main className="loading-page">
          <Loader2 className="animate-spin" />
          <span>Carregando seu acesso…</span>
        </main>
      ) : !user ? (
        <Login onLogin={(nextUser) => { setCustomerBrand(null); setUser(nextUser); }} team={team} />
      ) : team && !user.admin ? (
        <main className="dashboard">
          <div className="empty-card">
            <ShieldCheck size={36} />
            <h1>Acesso restrito à equipe</h1>
            <p>Seu e-mail não está autorizado para administrar a operação.</p>
            <a href="/" className="support-button">
              Ver minhas compras <ArrowRight size={18} />
            </a>
          </div>
        </main>
      ) : team ? (
        <Admin user={user} />
      ) : (
        <Customer user={user} phone={phone} />
      )}
      {!team && !user && <GuestChat />}
      <footer>
        <span>© {new Date().getFullYear()} Trackio</span>
        <span>Cuidando do caminho da sua compra.</span>
      </footer>
      <Toaster position="top-right" richColors />
    </div>
  );
}
