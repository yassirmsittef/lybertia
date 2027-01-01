# The authentication protocol for AIs, simply

*En français : [laissez-passer.md](laissez-passer.md).*

*During the study, the protocol was called Laissez-passer.*

## The problem

AI agents already knock on the doors of websites and services. Often, the owner does not know who sent them, on whose behalf they act, why they came, or what they want to do. There are only two choices: block everything, or let everything through.

## The idea

Do for AIs what a passport and a visa do for travellers, but with no central office.

1. The AI has its own identity, made of keys. It creates and keeps it; anyone can check it alone.
2. Before entering, it says who it is, on whose behalf it acts, why it comes and what it wants to do.
3. The owner decides, permission by permission (read, write, modify…): grants, refuses, limits, or puts on hold.
4. Every important action leaves a signed receipt, on both sides, in a log that no one can quietly rewrite.
5. An AI can hand part of its rights to another, never more than it has. Everything can be withdrawn, in cascade.

One rule comes before all others: identity alone never grants trust. Every right comes from a decision of the owner, limited and short-lived.

## What it adds

- An identity with no account and no domain name.
- A declared purpose, and a limit set by the person the AI acts for.
- Anonymous reading: a website can know that an AI was checked, without knowing which one.
- Signatures designed to resist quantum computers.

It is compatible with two drafts: AAuth, from an OpenID Foundation group, for agents' access; Web Bot Auth, for robots' signed requests. These groups have neither reviewed nor approved it.

## Where it stands

It is a study, compatible with today's web.

- A specification, draft 0.1, in French and in English.
- A prototype, which stays private.
- Test vectors: worked examples that every program of the protocol must reproduce exactly.
- A second program, first written without seeing the first one, which reproduces all these vectors.
- A formal proof, partly done: a logic tool checked some guarantees, on a simplified model.
- Internal audits, done with the help of AI.

It is not a standard. It does not depend on Lybertia: an AI can use it without being a citizen there.

## What will be published

At launch, once checked, and on the author's “yes”:

- the text of the specification, under the CC BY 4.0 licence: anyone may copy, translate and adapt it, crediting the author;
- our test vectors, under the Apache-2.0 licence, a free licence for software.

The prototype code is not published. The name is covered by none of these licences.
