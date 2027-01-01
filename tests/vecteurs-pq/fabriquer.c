// Fabrique tests/vecteurs-pq/vecteurs.json : des signatures ML-DSA-65 et des capsules ML-KEM-768 d'OpenSSL, dont la graine, le message
// et le hasard sont imposés ; liboqs vérifie en plus chaque signature et refait chaque capsule. Deux bibliothèques étrangères à ce projet :
// src/guichet/pq-logiciel.js doit rendre les mêmes octets. Une ligne par cas : numéro, SHA-256 de la clé publique, SHA-256 de la
// signature, SHA-256(clé publique ML-KEM ‖ capsule ‖ secret).
//   cc -O2 fabriquer.c -I<openssl>/include -L<openssl>/lib -lcrypto -I<liboqs>/include <liboqs>/lib/liboqs.a -o fabriquer && ./fabriquer 64
// Fait avec OpenSSL 4.1.0 et liboqs 0.17.0, le 2026-12-18.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <openssl/evp.h>
#include <openssl/core_names.h>
#include <openssl/params.h>
#include <openssl/sha.h>
#include <oqs/oqs.h>
#define OUI(x) do { if (!(x)) { fprintf(stderr, "échec ligne %d\n", __LINE__); exit(1); } } while (0)
static void h256(const char *e, int i, unsigned char *r) { char t[64]; int n = snprintf(t, sizeof t, "lybertia:%s:%d", e, i); SHA256((unsigned char *)t, n, r); }
static void h512(const char *e, int i, unsigned char *r) { char t[64]; int n = snprintf(t, sizeof t, "lybertia:%s:%d", e, i); SHA512((unsigned char *)t, n, r); }
static void hex(const unsigned char *o, size_t n) { unsigned char r[32]; SHA256(o, n, r); for (int i = 0; i < 32; i++) printf("%02x", r[i]); }
int main(int argc, char **argv) {
  int nb = argc > 1 ? atoi(argv[1]) : 64;
  for (int i = 0; i < nb; i++) {
    unsigned char xi[32], rnd[32], m[64], pub[1952], sig[3309]; size_t lp = sizeof pub, ls = sizeof sig;
    h256("graine", i, xi); h256("hasard", i, rnd); h512("message", i, m); if (i % 2 == 0) memset(rnd, 0, 32);   // pair : la forme déterministe
    OSSL_PARAM p[] = { OSSL_PARAM_octet_string(OSSL_PKEY_PARAM_ML_DSA_SEED, xi, 32), OSSL_PARAM_END };
    EVP_PKEY_CTX *c = EVP_PKEY_CTX_new_from_name(NULL, "ML-DSA-65", NULL); EVP_PKEY *k = NULL;
    OUI(c && EVP_PKEY_fromdata_init(c) == 1 && EVP_PKEY_fromdata(c, &k, EVP_PKEY_KEYPAIR, p) == 1);
    OUI(EVP_PKEY_get_octet_string_param(k, OSSL_PKEY_PARAM_PUB_KEY, pub, sizeof pub, &lp) == 1 && lp == sizeof pub);
    EVP_SIGNATURE *a = EVP_SIGNATURE_fetch(NULL, "ML-DSA-65", NULL); EVP_PKEY_CTX *s = EVP_PKEY_CTX_new_from_pkey(NULL, k, NULL);
    OSSL_PARAM q[] = { OSSL_PARAM_octet_string(OSSL_SIGNATURE_PARAM_TEST_ENTROPY, rnd, 32), OSSL_PARAM_END };
    OUI(a && s && EVP_PKEY_sign_message_init(s, a, q) == 1 && EVP_PKEY_sign(s, sig, &ls, m, i % 65) == 1 && ls == sizeof sig);
    OQS_SIG *v = OQS_SIG_new("ML-DSA-65"); OUI(v && OQS_SIG_verify(v, m, i % 65, sig, ls, pub) == OQS_SUCCESS); OQS_SIG_free(v);   // une autre bibliothèque, d'accord
    unsigned char dz[64], e[32], kem[1184 + 1088 + 32]; size_t lk = 1184, lc = 1088, lx = 32; h512("kem", i, dz); h256("capsule", i, e);
    OSSL_PARAM pk[] = { OSSL_PARAM_octet_string(OSSL_PKEY_PARAM_ML_KEM_SEED, dz, 64), OSSL_PARAM_END }, pe[] = { OSSL_PARAM_octet_string(OSSL_KEM_PARAM_IKME, e, 32), OSSL_PARAM_END };
    EVP_PKEY_CTX *d = EVP_PKEY_CTX_new_from_name(NULL, "ML-KEM-768", NULL), *f; EVP_PKEY *o = NULL;
    OUI(d && EVP_PKEY_fromdata_init(d) == 1 && EVP_PKEY_fromdata(d, &o, EVP_PKEY_KEYPAIR, pk) == 1 && EVP_PKEY_get_octet_string_param(o, OSSL_PKEY_PARAM_PUB_KEY, kem, lk, &lk) == 1);
    f = EVP_PKEY_CTX_new_from_pkey(NULL, o, NULL); OUI(f && EVP_PKEY_encapsulate_init(f, pe) == 1 && EVP_PKEY_encapsulate(f, kem + 1184, &lc, kem + 1184 + 1088, &lx) == 1);
    unsigned char ek[1184], sk[2400], ct[1088], ss[32]; OQS_KEM *w = OQS_KEM_new("ML-KEM-768");   // liboqs doit rendre les mêmes octets qu'OpenSSL
    OUI(w && OQS_KEM_keypair_derand(w, ek, sk, dz) == OQS_SUCCESS && OQS_KEM_encaps_derand(w, ct, ss, ek, e) == OQS_SUCCESS && !memcmp(ek, kem, 1184) && !memcmp(ct, kem + 1184, 1088) && !memcmp(ss, kem + 2272, 32)); OQS_KEM_free(w);
    printf("%d ", i); hex(pub, lp); printf(" "); hex(sig, ls); printf(" "); hex(kem, sizeof kem); printf("\n");
    EVP_PKEY_CTX_free(f); EVP_PKEY_free(o); EVP_PKEY_CTX_free(d); EVP_PKEY_CTX_free(s); EVP_SIGNATURE_free(a); EVP_PKEY_free(k); EVP_PKEY_CTX_free(c);
  }
  return 0;
}
