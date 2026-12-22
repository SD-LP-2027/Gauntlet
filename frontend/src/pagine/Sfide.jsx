/**
 * Pagina Sfide: segnaposto, il contenuto arriva con la Issue13.
 * Elenco dei livelli, creazione delle istanze, consegna ed esito.
 *
 * @param {object} props Le stesse per tutte le pagine, passate da App.
 * @param {string} props.indirizzo Indirizzo dell'utente connesso (forma checksum).
 * @param {object} props.contratti
 *   Oggetti Contract restituiti da creaContratti (gauntlet, attestato, cassaforte, tagliaIngenua, tagliaSicura, livelli).
 * @param {import("ethers").JsonRpcSigner} props.signer Signer di MetaMask.
 * @returns {JSX.Element}
 */
export default function Sfide({ indirizzo, contratti, signer }) {
  return (
    <section>
      <h2>Sfide</h2>
      <p>Pagina in arrivo con la #13.</p>
    </section>
  );
}
