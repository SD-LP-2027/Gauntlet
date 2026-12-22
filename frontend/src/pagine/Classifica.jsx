/**
 * Pagina Classifica: segnaposto, il contenuto arriva con la Issue14.
 * Punti per indirizzo, ricostruiti dagli eventi.
 *
 * @param {object} props Le stesse per tutte le pagine, passate da App.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {object} props.contratti
 *   Oggetti Contract restituiti da creaContratti (gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @returns {JSX.Element}
 */
export default function Classifica({ indirizzo, contratti, signer }) {
  return (
    <section>
      <h2>Classifica</h2>
      <p>Pagina in arrivo con la #14.</p>
    </section>
  );
}
